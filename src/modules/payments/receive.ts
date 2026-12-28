import { config } from "../../server/config.ts";
import { transaction, type Database, type Query } from "../../server/db.ts";
import { Refusal } from "../../server/refusal.ts";
import { itemsOf, lockOrder, openHold, type OrderRow } from "../orders.ts";
import { log } from "../../server/log.ts";
import { enqueuePurchase } from "../outbox.ts";
import { print } from "../receipt.ts";
import { canMove } from "../status.ts";
import { sell, setAside, type Units } from "../stock.ts";
import { readNotice, statusFrom, type OrderNotice } from "./notice.ts";
import { signatureMatches } from "./signature.ts";

export type NoticeOutcome = "applied" | "no_effect" | "mismatch" | "excess" | "payment_reused" | "repeated" | "unknown_order" | "ignored";

export function checkSignature(body: string, signature: string | null) {
  if (!signatureMatches(body, signature, config().NOTICE_SECRET)) throw new Refusal("invalid");
}

export async function receiveNotice(db: Database, body: string, signature: string | null): Promise<NoticeOutcome> {
  checkSignature(body, signature);
  let notice: OrderNotice | null;
  try {
    notice = readNotice(body);
  } catch {
    throw new Refusal("invalid");
  }
  return notice ? applyNotice(db, notice) : "ignored";
}

export async function applyNotice(db: Database, notice: OrderNotice) {
  const outcome = await settle(db, notice);
  if (["mismatch", "excess", "payment_reused", "unknown_order"].includes(outcome)) log("warn", "payment_notice_needs_a_look", { outcome });
  return outcome;
}

function settle(db: Database, notice: OrderNotice): Promise<NoticeOutcome> {
  return transaction(db, async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      "select s.id from shop s where s.id = (select shop_id from orders where id = $1) for key share",
      [notice.orderId],
    );
    const order = rows[0] && (await lockOrder(tx, rows[0].id, notice.orderId));
    if (!order) return "unknown_order";

    await tx.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [notice.paymentId]);
    const target = statusFrom(notice);
    const outcome = await judge(tx, order, notice, target);
    const { rowCount } = await tx.query(
      `insert into notice (id, shop_id, order_id, type, payment_id, amount_cents, currency, paid, outcome)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (id) do nothing`,
      [notice.id, order.shopId, order.id, notice.type, notice.paymentId, notice.amountCents, notice.currency, notice.paid, outcome],
    );
    if (!rowCount) {
      await print(tx, order.shopId, order.id, [{ kind: "notice_repeated" }]);
      return "repeated";
    }
    if (outcome === "excess") await returnExcess(tx, order, notice);
    else if (outcome !== "applied") await print(tx, order.shopId, order.id, [{ kind: "notice_received" }]);
    else if (target === "paid") await takeMoney(tx, order, notice);
    else await decline(tx, order);
    return outcome;
  });
}

type Judged = "applied" | "no_effect" | "mismatch" | "excess" | "payment_reused";

async function judge(tx: Query, order: OrderRow, notice: OrderNotice, target: ReturnType<typeof statusFrom>): Promise<Judged> {
  if (target === "paid") {
    const { rows } = await tx.query<{ order_id: string; payment_id: string }>("select order_id, payment_id from ledger where payment_id = $1 or (order_id = $2 and kind = 'order')", [notice.paymentId, order.id]);
    if (rows.some(({ order_id }) => order_id !== order.id)) return "payment_reused";
    if (rows.some(({ payment_id }) => payment_id === notice.paymentId)) return "no_effect";
    if (rows.length && notice.currency === "usd") return "excess";
  }
  if (notice.amountCents !== order.totalCents || notice.currency !== "usd") return "mismatch";
  return target !== null && canMove(order.status, target) ? "applied" : "no_effect";
}

async function giveBack(tx: Query, order: OrderRow, notice: OrderNotice, attempt: string) {
  await tx.query("insert into refund (shop_id, order_id, payment_id, attempt, amount_cents) values ($1, $2, $3, $4, $5)", [order.shopId, order.id, notice.paymentId, attempt, notice.amountCents]);
}

async function returnExcess(tx: Query, order: OrderRow, notice: OrderNotice) {
  await tx.query("insert into ledger (shop_id, order_id, payment_id, amount_cents, kind) values ($1, $2, $3, $4, 'excess')", [order.shopId, order.id, notice.paymentId, notice.amountCents]);
  await giveBack(tx, order, notice, `excess:${notice.id}`);
  await print(tx, order.shopId, order.id, [
    { kind: "notice_received" },
    { kind: "money_in", amountCents: notice.amountCents },
    { kind: "refund_out", amountCents: notice.amountCents },
  ]);
}

async function moveTo(tx: Query, order: OrderRow, status: "paid" | "declined" | "refunded") {
  await tx.query("update orders set status = $3, updated_at = now() where shop_id = $1 and id = $2", [order.shopId, order.id, status]);
}

async function decline(tx: Query, order: OrderRow) {
  await moveTo(tx, order, "declined");
  await print(tx, order.shopId, order.id, [{ kind: "notice_received" }, { kind: "payment_declined" }]);
}

async function takeMoney(tx: Query, order: OrderRow, notice: OrderNotice) {
  const items = await itemsOf(tx, order);
  const inStock = order.status !== "expired" || (await holdAgain(tx, order, items));
  await tx.query("insert into ledger (shop_id, order_id, payment_id, amount_cents) values ($1, $2, $3, $4)", [order.shopId, order.id, notice.paymentId, notice.amountCents]);
  const money = [{ kind: "notice_received" }, { kind: "money_in", amountCents: notice.amountCents }] as const;

  if (!inStock) {
    await giveBack(tx, order, notice, `late:${notice.id}`);
    await moveTo(tx, order, "refunded");
    await print(tx, order.shopId, order.id, [...money, { kind: "refund_out", amountCents: notice.amountCents }]);
    return;
  }

  await sell(tx, order.shopId, items);
  await tx.query("update hold set status = 'used' where shop_id = $1 and order_id = $2 and status = 'active'", [order.shopId, order.id]);
  await moveTo(tx, order, "paid");
  if (order.measure) await enqueuePurchase(tx, order, items);
  await print(tx, order.shopId, order.id, [...money, { kind: order.measure ? "measure_waiting" : "measure_skipped" }]);
}

async function holdAgain(tx: Query, order: OrderRow, items: Units[]) {
  await tx.query("savepoint before_hold");
  if (!(await setAside(tx, order.shopId, items))) {
    await tx.query("rollback to savepoint before_hold");
    return false;
  }
  await openHold(tx, order);
  return true;
}
