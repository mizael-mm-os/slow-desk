import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { CreateOrder, Method, OrderStatus, OrderView } from "../contract.ts";
import { transaction, type Database, type Query } from "../server/db.ts";
import { Refusal } from "../server/refusal.ts";
import { priceMoved, totalOf } from "./money.ts";
import { print } from "./receipt.ts";
import { enterShop, listVariants, openShopWithin } from "./shop.ts";
import { countUnits, inLockOrder, lockShelf, putBack, setAside, type Units } from "./stock.ts";

export const HOLD_MINUTES = 15;

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const newCode = () => Array.from(randomBytes(6), (byte) => ALPHABET[byte % 32]).join("");

export const orderSchema: z.ZodType<CreateOrder> = z.strictObject({
  key: z.uuid(),
  items: z
    .array(z.strictObject({ variant: z.string().min(1).max(60), quantity: z.int().min(1).max(99), seenPriceCents: z.int().min(1).max(10_000_000) }))
    .min(1)
    .max(12)
    .refine((items) => new Set(items.map(({ variant }) => variant)).size === items.length),
  method: z.enum(["card", "transfer"]),
  measure: z.boolean(),
});

export type OrderRow = { id: string; shopId: string; code: string; status: OrderStatus; method: Method; measure: boolean; totalCents: number };

const orderColumns = `o.id, o.shop_id as "shopId", o.code, o.status, o.method, o.measure, o.total_cents as "totalCents"`;

export async function itemsOf(db: Query, order: Pick<OrderRow, "id" | "shopId">) {
  const { rows } = await db.query<OrderView["items"][number]>(
    `select i.variant_id as variant, i.quantity, i.unit_cents as "unitCents"
     from order_item i join variant v on v.id = i.variant_id
     where i.shop_id = $1 and i.order_id = $2
     order by v.position`,
    [order.shopId, order.id],
  );
  return rows;
}

export async function lastPaidUnits(db: Query, shopId: string | null): Promise<Units[] | null> {
  if (!shopId) return null;
  const { rows } = await db.query<{ id: string; shopId: string }>(
    `select o.id, o.shop_id as "shopId"
     from orders o
     join shop s on s.id = o.shop_id and s.expires_at > now()
     join ledger l on l.shop_id = o.shop_id and l.order_id = o.id and l.kind = 'order'
     where o.shop_id = $1 and o.status = 'paid'
     order by l.id desc
     limit 1`,
    [shopId],
  );
  if (!rows[0]) return null;
  return (await itemsOf(db, rows[0])).map(({ variant, quantity }) => ({ variant, quantity }));
}

export async function findOrder(db: Query, shopId: string | null, code: string) {
  if (!shopId || !/^[0-9A-Z]{6}$/.test(code)) throw new Refusal("not_found");
  const { rows } = await db.query<OrderRow>(
    `select ${orderColumns} from orders o join shop s on s.id = o.shop_id and s.expires_at > now()
     where o.shop_id = $1 and o.code = $2`,
    [shopId, code],
  );
  if (!rows[0]) throw new Refusal("not_found");
  return rows[0];
}

export async function lockOrder(tx: Query, shopId: string, orderId: string) {
  const { rows } = await tx.query<OrderRow>(`select ${orderColumns} from orders o where o.shop_id = $1 and o.id = $2 for update`, [shopId, orderId]);
  return rows[0];
}

export async function viewOrder(db: Query, order: OrderRow): Promise<OrderView> {
  const items = await itemsOf(db, order);
  const { rows } = await db.query<{ expires_at: Date }>("select expires_at from hold where shop_id = $1 and order_id = $2 and status = 'active'", [order.shopId, order.id]);
  return { code: order.code, status: order.status, totalCents: order.totalCents, items, heldUntil: rows[0]?.expires_at.toISOString() ?? null };
}

export async function getOrder(db: Query, shopId: string | null, code: string) {
  return viewOrder(db, await findOrder(db, shopId, code));
}

export async function openHold(tx: Query, order: Pick<OrderRow, "id" | "shopId">) {
  await tx.query("insert into hold (shop_id, order_id, expires_at) values ($1, $2, now() + make_interval(mins => $3))", [order.shopId, order.id, HOLD_MINUTES]);
}

async function findByKey(tx: Query, shopId: string, key: string) {
  const { rows } = await tx.query<OrderRow>(`select ${orderColumns} from orders o where o.shop_id = $1 and o.key = $2`, [shopId, key]);
  return rows[0];
}

async function freeDeclined(tx: Query, shopId: string, wanted: Units[]) {
  const { rows } = await tx.query<OrderRow>(`select ${orderColumns} from orders o where o.shop_id = $1 and o.status = 'declined' order by o.id for update`, [shopId]);
  const declined = [];
  for (const order of rows) declined.push({ order, items: await itemsOf(tx, order) });
  if (declined.length) await lockShelf(tx, shopId, [...declined.flatMap(({ items }) => items), ...wanted]);
  for (const { order, items } of declined) await endHold(tx, order, items);
  return declined;
}

async function endHold(tx: Query, order: OrderRow, items: Units[]) {
  await tx.query("update hold set status = 'released' where shop_id = $1 and order_id = $2 and status = 'active'", [order.shopId, order.id]);
  await putBack(tx, order.shopId, items);
  await tx.query("update orders set status = 'expired', updated_at = now() where shop_id = $1 and id = $2", [order.shopId, order.id]);
}

export type Placed = { shopId: string; order: OrderRow; repeated: boolean };

async function place(tx: Query, wantedShop: string, request: CreateOrder, visitor: string | null): Promise<Placed> {
  const shopId = (await enterShop(tx, wantedShop)) ? wantedShop : await openShopWithin(tx, wantedShop, visitor);

  const earlier = await findByKey(tx, shopId, request.key);
  if (earlier) return { shopId, order: earlier, repeated: true };

  const items = inLockOrder(request.items);
  const { rows: found } = await tx.query<{ id: string; price_cents: number; available: number; may_change: boolean }>(
    `select v.id, v.price_cents, s.available,
       exists (select 1 from orders o where o.shop_id = $1 and (o.key = $3 or o.status = 'declined')) as may_change
     from variant v join stock s on s.shop_id = $1 and s.variant_id = v.id
     where v.id = any($2)`,
    [shopId, items.map(({ variant }) => variant), request.key],
  );
  const prices = new Map(found.map(({ id, price_cents }) => [id, price_cents]));
  if (prices.size !== items.length) throw new Refusal("invalid");
  if (priceMoved(items, prices)) throw new Refusal("price_changed");
  const shelf = new Map(found.map(({ id, available }) => [id, available]));
  if (!found[0]!.may_change && items.some(({ variant, quantity }) => shelf.get(variant)! < quantity)) throw new Refusal("sold_out");

  const priced = items.map(({ variant, quantity }) => ({ variant, quantity, unitCents: prices.get(variant)! }));
  const { rows } = await tx.query<OrderRow>(
    `insert into orders as o (shop_id, key, code, method, measure, total_cents) values ($1, $2, $3, $4, $5, $6)
     on conflict (shop_id, key) do nothing
     returning ${orderColumns}`,
    [shopId, request.key, newCode(), request.method, request.measure, totalOf(priced)],
  );
  const order = rows[0];
  if (!order) return { shopId, order: (await findByKey(tx, shopId, request.key))!, repeated: true };

  const freed = await freeDeclined(tx, shopId, priced);
  if (!(await setAside(tx, shopId, priced))) throw new Refusal("sold_out");
  for (const { variant, quantity, unitCents } of priced) {
    await tx.query("insert into order_item (shop_id, order_id, variant_id, quantity, unit_cents) values ($1, $2, $3, $4, $5)", [shopId, order.id, variant, quantity, unitCents]);
  }
  await openHold(tx, order);
  for (const { order: old, items: returned } of freed) await print(tx, shopId, old.id, [{ kind: "hold_released", count: countUnits(returned) }]);
  await print(tx, shopId, order.id, [
    { kind: "order_created", amountCents: order.totalCents },
    { kind: "items_held", count: countUnits(priced) },
  ]);
  return { shopId, order, repeated: false };
}

export async function createOrder(db: Database, shopId: string, request: CreateOrder, visitor: string | null = null) {
  try {
    return await transaction(db, (tx) => place(tx, shopId, request, visitor));
  } catch (error) {
    if (!(error instanceof Refusal) || (error.code !== "sold_out" && error.code !== "price_changed")) throw error;
    throw new Refusal(error.code, { variants: await listVariants(db, shopId) });
  }
}

export async function releaseExpiredHolds(db: Database, most = 50) {
  const { rows } = await db.query<{ shop_id: string; order_id: string }>(
    "select shop_id, order_id from hold where status = 'active' and expires_at <= now() order by expires_at limit $1",
    [most],
  );
  let released = 0;
  for (const { shop_id, order_id } of rows) if (await releaseHold(db, shop_id, order_id)) released++;
  return released;
}

function releaseHold(db: Database, shopId: string, orderId: string) {
  return transaction(db, async (tx) => {
    const { rowCount: shopStands } = await tx.query("select 1 from shop where id = $1 for key share", [shopId]);
    const order = shopStands ? await lockOrder(tx, shopId, orderId) : undefined;
    if (!order) return false;
    const { rowCount: due } = await tx.query("select 1 from hold where shop_id = $1 and order_id = $2 and status = 'active' and expires_at <= now()", [shopId, orderId]);
    if (!due) return false;
    const items = await itemsOf(tx, order);
    await endHold(tx, order, items);
    await print(tx, shopId, orderId, [{ kind: "hold_released", count: countUnits(items) }]);
    return true;
  });
}
