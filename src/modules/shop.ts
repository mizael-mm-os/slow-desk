import { randomUUID } from "node:crypto";
import type { Variant } from "../contract.ts";
import { config } from "../server/config.ts";
import { transaction, type Database, type Query } from "../server/db.ts";
import { limitUse, TEN_MINUTES } from "../server/limits.ts";
import { Refusal } from "../server/refusal.ts";

export const SHOP_HOURS = 24;

const CREATION_LOCK = 3211;
const NEW_SHOPS_IN_TEN_MINUTES = 30;

export async function enterShop(tx: Query, id: string) {
  const { rowCount } = await tx.query("select 1 from shop where id = $1 and expires_at > now() for key share", [id]);
  return rowCount === 1;
}

async function makeRoomFor(tx: Query, visitor: string) {
  const { rows } = await tx.query<{ total: number }>("select count(*)::integer as total from shop where address = $1 and expires_at > now()", [visitor]);
  if (rows[0]!.total < config().SHOPS_PER_ADDRESS * config().LIMIT_MULTIPLIER) return;
  const { rows: room } = await tx.query<{ made: number }>("select make_room_for($1) as made", [visitor]);
  if (!room[0]!.made) throw new Refusal("busy", { retryAfter: 60 });
}

async function insertShop(tx: Query, id: string, visitor: string | null) {
  const { rowCount } = await tx.query("insert into shop (id, expires_at, address) values ($1, now() + make_interval(hours => $2), $3) on conflict do nothing", [id, SHOP_HOURS, visitor]);
  return rowCount === 1;
}

export async function openShopWithin(tx: Query, wanted: string, visitor: string | null) {
  await tx.query("select pg_advisory_xact_lock($1)", [CREATION_LOCK]);
  if (await enterShop(tx, wanted)) return wanted;
  if (visitor) {
    await limitUse(tx, visitor, { name: "new-shop", most: NEW_SHOPS_IN_TEN_MINUTES, seconds: TEN_MINUTES });
    await makeRoomFor(tx, visitor);
  }
  const { rows } = await tx.query<{ total: number }>("select count(*)::integer as total from shop");
  if (rows[0]!.total >= config().MAX_SHOPS) {
    const { rows: room } = await tx.query<{ made: number }>("select make_room() as made");
    if (!room[0]!.made) throw new Refusal("busy", { retryAfter: 60 });
  }
  let id = wanted;
  if (!(await insertShop(tx, id, visitor))) await insertShop(tx, (id = randomUUID()), visitor);
  await tx.query("insert into stock (shop_id, variant_id, opening, available) select $1, id, initial_stock, initial_stock from variant", [id]);
  return id;
}

export function openShop(db: Database, id: string) {
  return transaction(db, (tx) => openShopWithin(tx, id, null));
}

export async function purgeShops(db: Database, most = 200) {
  const { rows } = await db.query<{ purged: number }>("select purge_shops($1) as purged", [most]);
  return rows[0]!.purged;
}

export async function listVariants(db: Query, shopId: string | null) {
  const { rows } = await db.query<Omit<Variant, "heldUntil"> & { heldUntil: Date | null }>(
    `select v.id, v.product_id as product, v.option, v.price_cents as "priceCents",
       coalesce(s.available, v.initial_stock) as available,
       coalesce(s.held, 0) as "heldForYou",
       case when s.held > 0 then (
         select min(d.expires_at) from order_item i
         join hold d on d.shop_id = i.shop_id and d.order_id = i.order_id and d.status = 'active'
         where i.shop_id = s.shop_id and i.variant_id = s.variant_id
       ) end as "heldUntil"
     from variant v
     left join (stock s join shop h on h.id = s.shop_id and h.expires_at > now())
       on s.variant_id = v.id and s.shop_id = $1
     order by v.position`,
    [shopId],
  );
  return rows.map((row): Variant => ({ ...row, heldUntil: row.heldUntil?.toISOString() ?? null }));
}
