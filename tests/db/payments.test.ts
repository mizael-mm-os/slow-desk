import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import type { OrderNotice } from "../../src/modules/payments/notice.ts";
import { brokenStock, prepare, request } from "./support.ts";

const { db, owner, close } = await prepare("test_payments");
const { createOrder, getOrder, releaseExpiredHolds } = await import("../../src/modules/orders.ts");
const { applyNotice, receiveNotice } = await import("../../src/modules/payments/receive.ts");
const { readNotice } = await import("../../src/modules/payments/notice.ts");
const { buildNotice, signedNotice } = await import("../../src/modules/payments/simulator.ts");
const { sign } = await import("../../src/modules/payments/signature.ts");
const { readReceipt } = await import("../../src/modules/receipt.ts");
const { needsAttention, readStatus } = await import("../../src/modules/status-report.ts");
const { noteError } = await import("../../src/server/log.ts");
const { openShop } = await import("../../src/modules/shop.ts");

after(close);

async function newOrder(items: Record<string, number> = { pen: 1 }, changes = {}, shop?: string) {
  const shopId = shop ?? randomUUID();
  if (!shop) await openShop(db, shopId);
  const { order } = await createOrder(db, shopId, request(items, changes));
  const notice = (approved = true, different: Partial<OrderNotice> = {}) => ({ ...readNotice(JSON.stringify(buildNotice(order, approved)))!, ...different });
  return { shopId, order, notice };
}

async function books(orderId: string) {
  const { rows } = await db.query(
    `select status,
       (select count(*)::integer from ledger where order_id = o.id) as ledger,
       (select count(*)::integer from refund where order_id = o.id) as refund,
       (select count(*)::integer from outbox where order_id = o.id) as outbox
     from orders o where id = $1`,
    [orderId],
  );
  return rows[0];
}

const kinds = async (shopId: string, after = 2) => (await readReceipt(db, shopId, after)).lines.map(({ kind }) => kind);
const expire = (orderId: string) => owner.query("update hold set expires_at = now() - interval '1 second' where order_id = $1 and status = 'active'", [orderId]);

test("10 equal notices at the same time put the money in the till once", async () => {
  const { shopId, order, notice } = await newOrder();
  const paid = notice();
  const outcomes = await Promise.all(Array.from({ length: 10 }, () => applyNotice(db, paid)));
  assert.equal(outcomes.filter((outcome) => outcome === "applied").length, 1);
  assert.equal(outcomes.filter((outcome) => outcome === "repeated").length, 9);
  assert.deepEqual(await books(order.id), { status: "paid", ledger: 1, refund: 0, outbox: 1 });
  assert.deepEqual(await kinds(shopId), ["notice_received", "money_in", "measure_waiting", ...Array(9).fill("notice_repeated")]);
  assert.equal(await brokenStock(db, shopId), 0);
});

test("two different notices for the same order still count once", async () => {
  const { order, notice } = await newOrder();
  await Promise.all([applyNotice(db, notice()), applyNotice(db, notice(true, { id: "evt_other" }))]);
  assert.deepEqual(await books(order.id), { status: "paid", ledger: 1, refund: 0, outbox: 1 });
});

test("a declined card keeps the hold and can be paid later", async () => {
  const { shopId, order, notice } = await newOrder();
  assert.equal(await applyNotice(db, notice(false)), "applied");
  const declined = await getOrder(db, shopId, order.code);
  assert.equal(declined.status, "declined");
  assert.ok(declined.heldUntil);
  assert.equal(await applyNotice(db, notice()), "applied");
  assert.equal(await applyNotice(db, notice(false)), "no_effect");
  assert.deepEqual(await books(order.id), { status: "paid", ledger: 1, refund: 0, outbox: 1 });
});

test("a refused measurement never enters the queue", async () => {
  const { shopId, order, notice } = await newOrder({ pen: 1 }, { measure: false });
  await applyNotice(db, notice());
  assert.deepEqual(await books(order.id), { status: "paid", ledger: 1, refund: 0, outbox: 0 });
  assert.deepEqual(await kinds(shopId), ["notice_received", "money_in", "measure_skipped"]);
});

test("a late payment with units on the shelf becomes a sale", async () => {
  const { shopId, order, notice } = await newOrder({ lamp: 1, pen: 2 });
  await expire(order.id);
  await releaseExpiredHolds(db);
  assert.equal(await applyNotice(db, notice()), "applied");
  assert.deepEqual(await books(order.id), { status: "paid", ledger: 1, refund: 0, outbox: 1 });
  assert.deepEqual(await kinds(shopId), ["hold_released", "notice_received", "money_in", "measure_waiting"]);
  assert.equal(await brokenStock(db, shopId), 0);
});

test("a late payment without units is refunded in the same act", async () => {
  const { shopId, order, notice } = await newOrder({ lamp: 1, dripper: 1 });
  await expire(order.id);
  await releaseExpiredHolds(db);
  await newOrder({ lamp: 1 }, {}, shopId);
  assert.equal(await applyNotice(db, notice()), "applied");
  assert.deepEqual(await books(order.id), { status: "refunded", ledger: 1, refund: 1, outbox: 0 });
  assert.deepEqual(await kinds(shopId, 5), ["notice_received", "money_in", "refund_out"]);
  assert.equal(await applyNotice(db, notice()), "repeated");
  assert.equal(await applyNotice(db, notice(true, { id: "evt_again" })), "no_effect");
  assert.deepEqual(await books(order.id), { status: "refunded", ledger: 1, refund: 1, outbox: 0 });
  assert.equal(await brokenStock(db, shopId), 0);
});

test("a second real charge goes in as excess and out in the same act, and the sale stays one", async () => {
  const { shopId, order, notice } = await newOrder();
  await applyNotice(db, notice());
  const second = notice(true, { id: "evt_second", paymentId: "pi_second", amountCents: 2500 });
  const outcomes = await Promise.all([applyNotice(db, second), applyNotice(db, second), applyNotice(db, { ...second, id: "evt_second_again" })]);
  assert.equal(outcomes.filter((outcome) => outcome === "excess").length, 1);
  assert.deepEqual(await books(order.id), { status: "paid", ledger: 2, refund: 1, outbox: 1 });
  const { rows } = await db.query("select l.kind, l.amount_cents as paid, r.amount_cents as returned from ledger l left join refund r using (payment_id) where l.order_id = $1 order by l.id", [order.id]);
  assert.deepEqual(rows, [{ kind: "order", paid: 2400, returned: null }, { kind: "excess", paid: 2500, returned: 2500 }]);
  const money = (await readReceipt(db, shopId, 2)).lines.filter(({ amountCents }) => amountCents).map(({ kind, amountCents }) => [kind, amountCents]);
  assert.deepEqual(money, [["money_in", 2400], ["money_in", 2500], ["refund_out", 2500]]);
  await assert.rejects(owner.query("insert into ledger (shop_id, order_id, payment_id, amount_cents) values ($1, $2, 'pi_third', 1)", [shopId, order.id]), /ledger_one_sale_per_order/);
});

test("two different charges at the same time: one is the sale, the other goes back", async () => {
  const { shopId, order, notice } = await newOrder();
  const outcomes = await Promise.all([applyNotice(db, notice()), applyNotice(db, notice(true, { id: "evt_twin", paymentId: "pi_twin" }))]);
  assert.deepEqual(outcomes.sort(), ["applied", "excess"]);
  assert.deepEqual(await books(order.id), { status: "paid", ledger: 2, refund: 1, outbox: 1 });
  assert.equal(await brokenStock(db, shopId), 0);
});

test("one payment never pays two orders, even at the same time", async () => {
  const [one, two] = [await newOrder(), await newOrder()];
  const outcomes = await Promise.all([one, two].map(({ notice }, index) => applyNotice(db, notice(true, { id: `evt_shared_${index}`, paymentId: "pi_shared" }))));
  assert.deepEqual(outcomes.sort(), ["applied", "payment_reused"]);
  const { rows } = await db.query("select count(*)::integer as total from ledger where payment_id = 'pi_shared'");
  assert.equal(rows[0].total, 1);
});

test("the status report sees differences in the till and on the shelf", async () => {
  const clean = await readStatus(db);
  const { order, shopId } = await newOrder();
  await owner.query("insert into ledger (shop_id, order_id, payment_id, amount_cents) values ($1, $2, 'pi_odd', 700)", [shopId, order.id]);
  await owner.query("update stock set available = available - 2, sold = sold + 2 where shop_id = $1 and variant_id = 'pen'", [shopId]);
  await expire(order.id);
  await noteError(db, "test", new Error("counted"));
  const report = await readStatus(db);
  assert.equal(report.tillDifferenceCents - clean.tillDifferenceCents, 700);
  assert.equal(report.stockDifferenceUnits - clean.stockDifferenceUnits, 2);
  assert.equal(report.expiredHoldsNotReleased, 1);
  assert.equal(report.errorsLastHour, 1);
  assert.equal(needsAttention(report), true);
  await owner.query("delete from shop where id = $1", [shopId]);
});

test("refunds never pass what was paid, even at the same time", async () => {
  const { shopId, order, notice } = await newOrder();
  const refund = (cents: number) => db.query("insert into refund (shop_id, order_id, payment_id, attempt, amount_cents) values ($1, $2, $3, $4, $5)", [shopId, order.id, notice().paymentId, randomUUID(), cents]);
  await assert.rejects(refund(1), /larger than what was paid/);
  await applyNotice(db, notice());
  const results = await Promise.allSettled(Array.from({ length: 6 }, () => refund(1000)));
  assert.equal(results.filter(({ status }) => status === "fulfilled").length, 2);
  await assert.rejects(refund(401), /larger than what was paid/);
  await refund(400);
});

test("a paid order can only become refunded", async () => {
  const { order, notice } = await newOrder();
  await applyNotice(db, notice());
  for (const status of ["awaiting", "declined", "expired"]) await assert.rejects(owner.query("update orders set status = $2 where id = $1", [order.id, status]), /cannot go from paid/);
  await owner.query("update orders set status = 'refunded' where id = $1", [order.id]);
  await assert.rejects(owner.query("update orders set status = 'paid' where id = $1", [order.id]), /cannot go from refunded/);
});

test("wrong amount, wrong currency and unknown order put nothing in the till", async () => {
  const { order, notice } = await newOrder();
  assert.equal(await applyNotice(db, notice(true, { amountCents: 1, id: "evt_amount" })), "mismatch");
  assert.equal(await applyNotice(db, notice(true, { currency: "eur", id: "evt_currency" })), "mismatch");
  assert.equal(await applyNotice(db, notice(true, { orderId: randomUUID(), id: "evt_unknown" })), "unknown_order");
  assert.deepEqual(await books(order.id), { status: "awaiting", ledger: 0, refund: 0, outbox: 0 });
});

test("a notice without a good signature or shape is refused before the database", async () => {
  const { order } = await newOrder();
  const { body, signature } = signedNotice(buildNotice(order, true));
  const signText = (text: string) => sign(text, process.env.NOTICE_SECRET!);
  const invalid = (error: { code?: string }) => error.code === "invalid";
  await assert.rejects(receiveNotice(db, body, null), invalid);
  await assert.rejects(receiveNotice(db, body.replace("2400", "2401"), signature), invalid);
  await assert.rejects(receiveNotice(db, "{}", signText("{}")), invalid);
  await assert.rejects(receiveNotice(db, "not json", signText("not json")), invalid);
  assert.equal((await books(order.id)).ledger, 0);
});

test("ordering, releasing and paying at the same time never deadlock and the shelf adds up", async () => {
  const shopId = randomUUID();
  await openShop(db, shopId);
  const deadlocks = async () => Number((await owner.query("select deadlocks from pg_stat_database where datname = current_database()")).rows[0].deadlocks);
  const before = await deadlocks();
  const bags: Record<string, number>[] = [{ pen: 1, lamp: 1, timer: 1 }, { timer: 1, pen: 1 }, { tray: 1, timer: 1, dripper: 1 }, { lamp: 1, dripper: 1 }];
  let paid = 0;
  let expired = 0;
  for (let round = 0; round < 4; round++) {
    const placed = (await Promise.allSettled(bags.map((bag) => newOrder(bag, {}, shopId)))).flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
    const results = await Promise.allSettled([
      ...placed.flatMap(({ order, notice }, index) => [
        ...(index % 2 ? [expire(order.id).then(() => releaseExpiredHolds(db))] : []),
        applyNotice(db, notice()),
        applyNotice(db, notice()),
      ]),
      releaseExpiredHolds(db),
      ...bags.map((bag) => newOrder(bag, {}, shopId).then(({ order }) => expire(order.id)).then(() => releaseExpiredHolds(db))),
    ]);
    for (const result of results) if (result.status === "rejected") assert.equal(result.reason.code, "sold_out", String(result.reason));
    await releaseExpiredHolds(db);
  }
  const { rows } = await db.query("select status, count(*)::integer as total from orders where shop_id = $1 group by status", [shopId]);
  for (const { status, total } of rows) {
    if (status === "paid") paid = total;
    if (status === "expired") expired = total;
  }
  assert.ok(paid > 0 && expired > 0, JSON.stringify(rows));
  assert.equal(await brokenStock(db, shopId), 0);
  const { rows: lines } = await db.query("select count(*)::integer as total, max(id) as last from receipt_line where shop_id = $1", [shopId]);
  assert.equal(lines[0].total, lines[0].last);
  assert.equal(await deadlocks(), before);
});

const lampOf = async (shopId: string) => (await db.query("select available, held, sold from stock where shop_id = $1 and variant_id = 'lamp'", [shopId])).rows[0];

test("declined on the last lamp, the buyer changes to a transfer and gets it", async () => {
  const { shopId, order, notice } = await newOrder({ lamp: 1 });
  await applyNotice(db, notice(false));
  const next = await newOrder({ lamp: 1 }, { method: "transfer" }, shopId);
  assert.equal((await getOrder(db, shopId, order.code)).status, "expired");
  assert.deepEqual((await readReceipt(db, shopId, 4)).lines.map((line) => [line.order, line.kind, line.count]), [
    [order.code, "hold_released", 1], [next.order.code, "order_created", null], [next.order.code, "items_held", 1],
  ]);
  assert.equal(await applyNotice(db, next.notice()), "applied");
  assert.deepEqual(await lampOf(shopId), { available: 0, held: 0, sold: 1 });
  assert.equal(await brokenStock(db, shopId), 0);
});

test("only declined orders of the same shop lose the hold, and only when the new one fits", async () => {
  const waiting = await newOrder({ lamp: 1 });
  await assert.rejects(newOrder({ lamp: 1 }, {}, waiting.shopId), { code: "sold_out" });
  assert.equal((await getOrder(db, waiting.shopId, waiting.order.code)).status, "awaiting");
  const elsewhere = await newOrder({ lamp: 1 });
  await applyNotice(db, elsewhere.notice(false));
  await newOrder({ pen: 1 });
  assert.equal((await getOrder(db, elsewhere.shopId, elsewhere.order.code)).status, "declined");
  await assert.rejects(newOrder({ lamp: 2 }, {}, elsewhere.shopId), { code: "sold_out" });
  const kept = await getOrder(db, elsewhere.shopId, elsewhere.order.code);
  assert.ok(kept.status === "declined" && kept.heldUntil);
});

test("the old payment arrives together with the new order: 1 lamp sold and no money lost", async (t) => {
  const seen = { oldWon: 0, newWon: 0 };
  for (let round = 0; round < 20; round++) {
    const { shopId, order, notice } = await newOrder({ lamp: 1 });
    await applyNotice(db, notice(false));
    const late = () => sleep((round % 10) * 8).then(() => applyNotice(db, notice()));
    const buy = () => newOrder({ lamp: 1 }, { method: "transfer" }, shopId);
    const [first, second] = await Promise.allSettled(round % 2 ? [buy(), late()] : [late(), buy()]);
    const [bought, paid] = round % 2 ? [first, second] : [second, first];
    assert.equal(paid!.status, "fulfilled");
    const old = await books(order.id);
    if (bought!.status === "fulfilled") {
      seen.newWon++;
      assert.deepEqual(old, { status: "refunded", ledger: 1, refund: 1, outbox: 0 });
      await applyNotice(db, (bought!.value as Awaited<ReturnType<typeof newOrder>>).notice());
    } else {
      seen.oldWon++;
      assert.equal(bought!.reason.code, "sold_out");
      assert.deepEqual(old, { status: "paid", ledger: 1, refund: 0, outbox: 1 });
    }
    assert.deepEqual(await lampOf(shopId), { available: 0, held: 0, sold: 1 });
    assert.equal(await brokenStock(db, shopId), 0);
    const { rows } = await db.query("select (select sum(amount_cents) from ledger where shop_id = $1)::integer - coalesce((select sum(amount_cents) from refund where shop_id = $1), 0)::integer as kept", [shopId]);
    assert.equal(rows[0].kept, 6800);
  }
  t.diagnostic(JSON.stringify(seen));
  assert.ok(seen.oldWon > 0 && seen.newWon > 0, JSON.stringify(seen));
});

test("many new orders and late payments over declined orders never deadlock", async () => {
  const deadlocks = async () => Number((await owner.query("select deadlocks from pg_stat_database where datname = current_database()")).rows[0].deadlocks);
  const before = await deadlocks();
  for (let round = 0; round < 8; round++) {
    const one = await newOrder({ tray: 1, lamp: 1 });
    const two = await newOrder({ timer: 1, pen: 1 }, {}, one.shopId);
    await Promise.all([applyNotice(db, one.notice(false)), applyNotice(db, two.notice(false))]);
    const results = await Promise.allSettled([
      newOrder({ dripper: 1, timer: 1 }, {}, one.shopId),
      applyNotice(db, two.notice()),
      newOrder({ lamp: 1, dripper: 1, tray: 1 }, {}, one.shopId),
      applyNotice(db, one.notice()),
      newOrder({ pen: 1, filters: 1 }, {}, one.shopId),
    ]);
    for (const result of results) if (result.status === "rejected") assert.equal(result.reason.code, "sold_out", String(result.reason));
    assert.equal(await brokenStock(db, one.shopId), 0);
  }
  await sleep(1100);
  assert.equal(await deadlocks(), before);
});
