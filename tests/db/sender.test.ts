import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, after, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import type { Destination } from "../../src/modules/outbox.ts";
import { config } from "../../src/server/config.ts";
import { prepare, request } from "./support.ts";

const { db, owner, close } = await prepare("test_sender");
const { createOrder } = await import("../../src/modules/orders.ts");
const { deliverDue, reportDestination } = await import("../../src/modules/outbox.ts");
const { applyNotice, receiveNotice } = await import("../../src/modules/payments/receive.ts");
const { readNotice } = await import("../../src/modules/payments/notice.ts");
const { releaseStuck } = await import("../../src/modules/queue.ts");
const { buildNotice, deliverBankNotices, pay } = await import("../../src/modules/payments/simulator.ts");
const { runSender } = await import("../../src/modules/sender.ts");
const { openShop } = await import("../../src/modules/shop.ts");

let shopId = "";
let sends: string[] = [];
let up = true;

const report = reportDestination(db);
const destination: Destination = {
  async send(measurement, signal) {
    sends.push(measurement.key);
    if (!up) throw new Error("The destination is down.");
    await sleep(20);
    await report.send(measurement, signal);
  },
};

beforeEach(async () => {
  shopId = randomUUID();
  sends = [];
  up = true;
  await openShop(db, shopId);
});
afterEach(() => owner.query("delete from shop"));
after(close);

async function sellMany(many: number) {
  for (let sale = 0; sale < many; sale++) {
    const { order } = await createOrder(db, shopId, request({ filters: 1 }));
    await applyNotice(db, readNotice(JSON.stringify(buildNotice(order, true)))!);
  }
}

const dueNow = () => owner.query("update outbox set next_attempt_at = now() where status = 'waiting'");

async function totals() {
  const { rows } = await db.query(
    `select (select count(*)::integer from outbox where status = 'waiting') as waiting,
       (select count(*)::integer from outbox where status = 'sent') as sent,
       (select count(*)::integer from outbox where status = 'stuck') as stuck,
       (select count(*)::integer from report_entry) as report,
       (select count(*)::integer from receipt_line where kind = 'measure_sent') as printed`,
  );
  return rows[0];
}

let storeAnswers = true;
const bank = createServer(async (incoming, outgoing) => {
  if (!storeAnswers) return void outgoing.writeHead(503).end();
  const parts: Buffer[] = [];
  for await (const part of incoming) parts.push(part);
  await receiveNotice(db, Buffer.concat(parts).toString(), String(incoming.headers["stripe-signature"]));
  outgoing.end("{}");
});
await new Promise<void>((ready) => bank.listen(0, "127.0.0.1", ready));
config().INTERNAL_URL = `http://127.0.0.1:${(bank.address() as AddressInfo).port}`;
after(() => bank.close());

const bankDueNow = () => owner.query("update bank_notice set next_attempt_at = now() where status = 'waiting'");

test("a transfer waits in the database and is confirmed by whoever comes next", async () => {
  const { order } = await createOrder(db, shopId, request({ pen: 1 }, { method: "transfer" }));
  assert.equal((await pay(db, shopId, order.code, "approve")).status, "awaiting");
  assert.equal((await pay(db, shopId, order.code, "approve")).status, "awaiting");
  assert.equal(await deliverBankNotices(db), 0);
  await bankDueNow();
  assert.equal((await Promise.all([deliverBankNotices(db), deliverBankNotices(db)])).reduce((sum, value) => sum + value, 0), 1);
  assert.equal((await pay(db, shopId, order.code, "leave")).status, "paid");
});

test("a card notice that fails now goes to the same queue and arrives later", async () => {
  const { order } = await createOrder(db, shopId, request({ pen: 1 }));
  storeAnswers = false;
  assert.equal((await pay(db, shopId, order.code, "approve")).status, "awaiting");
  storeAnswers = true;
  await bankDueNow();
  assert.equal(await deliverBankNotices(db), 1);
  assert.equal((await pay(db, shopId, order.code, "leave")).status, "paid");
  const { rows } = await db.query("select status, attempts from bank_notice");
  assert.deepEqual(rows, [{ status: "sent", attempts: 2 }]);
});

test("two senders at the same time never send twice", async () => {
  await sellMany(12);
  const stopping = new AbortController();
  const senders = [1, 2].map(() => runSender({ db, destination, signal: stopping.signal, pauseMs: 20 }));
  for (let tries = 0; tries < 200 && (await totals()).sent < 12; tries++) await sleep(50);
  stopping.abort();
  await Promise.all(senders);
  assert.equal(sends.length, 12);
  assert.equal(new Set(sends).size, 12);
  assert.deepEqual(await totals(), { waiting: 0, sent: 12, stuck: 0, report: 12, printed: 12 });
});

test("the destination goes down and comes back: nothing is lost", async () => {
  await sellMany(5);
  up = false;
  await deliverDue(db, destination);
  assert.deepEqual(await totals(), { waiting: 5, sent: 0, stuck: 0, report: 0, printed: 0 });
  assert.equal((await deliverDue(db, destination)).claimed, 0);
  up = true;
  await dueNow();
  await deliverDue(db, destination);
  assert.deepEqual(await totals(), { waiting: 0, sent: 5, stuck: 0, report: 5, printed: 5 });
});

test("8 failures stop the attempts, and a person can put it back in line", async () => {
  await sellMany(1);
  up = false;
  for (let attempt = 1; attempt <= 9; attempt++) {
    await dueNow();
    await deliverDue(db, destination);
  }
  assert.equal(sends.length, 8);
  assert.equal((await totals()).stuck, 1);
  up = true;
  assert.equal(await releaseStuck(db), 1);
  await deliverDue(db, destination);
  assert.deepEqual(await totals(), { waiting: 0, sent: 1, stuck: 0, report: 1, printed: 1 });
});

test("a sender that dies after sending is repeated, and the report still counts once", async () => {
  await sellMany(1);
  const { rows } = await owner.query("update outbox set attempts = 1, next_attempt_at = now() - interval '1 second' returning key, shop_id, order_id, payload");
  await report.send({ key: rows[0].key, shopId: rows[0].shop_id, orderId: rows[0].order_id, payload: rows[0].payload }, AbortSignal.timeout(1000));
  await deliverDue(db, destination);
  assert.deepEqual(await totals(), { waiting: 0, sent: 1, stuck: 0, report: 1, printed: 1 });
});

test("a destination that never answers does not hold the sender", async () => {
  await sellMany(1);
  const start = performance.now();
  await deliverDue(db, { send: () => new Promise(() => undefined) });
  assert.ok(performance.now() - start < 6000);
  const { rows } = await db.query("select status, last_error from outbox");
  assert.deepEqual(rows[0], { status: "waiting", last_error: "The destination took too long." });
});

test("asked to stop, the sender finishes what it started", async () => {
  await sellMany(6);
  const stopping = new AbortController();
  const slow: Destination = {
    async send(measurement, signal) {
      stopping.abort();
      await sleep(200);
      await destination.send(measurement, signal);
    },
  };
  await runSender({ db, destination: slow, signal: stopping.signal });
  const { sent, waiting, report: received } = await totals();
  assert.equal(sent, received);
  assert.equal(sent + waiting, 6);
  assert.equal(sent, 6);
});
