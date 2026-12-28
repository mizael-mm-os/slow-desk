import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { sign } from "../../src/modules/payments/signature.ts";
import { NOTICE_SECRET, order, prepareDatabases, startStore, Visitor } from "./support.ts";

const { owner, urls, close } = await prepareDatabases("test_routes");
const store = await startStore(3211, urls);
after(async () => {
  await store.stop();
  await close();
});

const count = async (sql: string, values: unknown[] = []) => Number((await owner.query(sql, values)).rows[0].count);
const shopOf = (visitor: Visitor) => visitor.cookie.split("=")[1]!.split(".")[0]!;

async function withOrder() {
  const visitor = new Visitor(store);
  await visitor.send("/api/shop");
  const placed = await visitor.post("/api/orders", order());
  assert.equal(placed.status, 201);
  const { rows } = await owner.query("select id from orders where shop_id = $1 and code = $2", [shopOf(visitor), placed.body.code]);
  return { visitor, code: placed.body.code as string, id: rows[0].id as string };
}

function paidNotice(orderId: string, changes: { event?: string; payment?: string } = {}) {
  const body = JSON.stringify({
    id: changes.event ?? `evt_${randomUUID()}`,
    type: "checkout.session.completed",
    livemode: false,
    data: { object: { currency: "usd", metadata: { order_id: orderId }, payment_status: "paid", payment_intent: changes.payment ?? `pi_${orderId}`, amount_total: 2400 } },
  });
  return { body, headers: { "stripe-signature": sign(body, NOTICE_SECRET) } };
}

test("origin: writing from another site, or without saying where from, is refused", async () => {
  const { visitor, code } = await withOrder();
  for (const [path, body] of [["/api/orders", order()], [`/api/orders/${code}/pay`, { outcome: "approve" }], ["/api/lab/notices", {}]] as const) {
    assert.equal((await visitor.post(path, body, { origin: "https://elsewhere.test" })).status, 403, path);
    assert.equal((await visitor.send(path, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } })).status, 403, path);
  }
  assert.equal((await visitor.send(`/api/orders/${code}`)).body.status, "awaiting");
});

test("type: only JSON is accepted", async () => {
  const { visitor, code } = await withOrder();
  for (const type of ["text/plain", "application/x-www-form-urlencoded"]) {
    assert.equal((await visitor.post("/api/orders", order(), { "content-type": type })).status, 415);
    assert.equal((await visitor.post(`/api/orders/${code}/pay`, { outcome: "approve" }, { "content-type": type })).status, 415);
  }
});

test("shape: an extra field is refused", async () => {
  const visitor = new Visitor(store);
  assert.equal((await visitor.post("/api/orders", { ...order(), totalCents: 1 })).status, 400);
});

test("size: a large body is refused, even without a declared length", async () => {
  const visitor = new Visitor(store);
  const padded = `${" ".repeat(5000)}${JSON.stringify(order())}`;
  assert.equal((await visitor.post("/api/orders", padded)).status, 413);
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(padded)); controller.close(); } });
  assert.equal((await visitor.send("/api/orders", { method: "POST", body: stream, headers: { origin: store.origin, "content-type": "application/json" } })).status, 413);
  const { id } = await withOrder();
  const { body } = paidNotice(id);
  const large = `${" ".repeat(70_000)}${body}`;
  assert.equal((await visitor.send("/api/payments/notices", { method: "POST", body: large, headers: { "stripe-signature": sign(large, NOTICE_SECRET) } })).status, 413);
});

test("limit and proxy header: 30 orders per address, whatever X-Forwarded-For says", async () => {
  const visitor = new Visitor(store);
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 32; attempt++) statuses.push((await visitor.post("/api/orders", {}, { "x-forwarded-for": `203.0.113.${attempt}` })).status);
  assert.deepEqual(statuses, [...Array(30).fill(400), 429, 429]);
  const refused = await visitor.post("/api/orders", {});
  assert.equal(refused.body.error, "too_many");
  const wait = Number(refused.headers.get("retry-after"));
  assert.ok(wait > 0 && wait <= 600);
  assert.equal((await new Visitor(store).post("/api/orders", {})).status, 400);
});

test("limit: 30 experiments in 10 minutes per address, all three together", async () => {
  const visitor = new Visitor(store);
  const run = async (attempt: number) => (await visitor.post(`/api/lab/${["notices", "race", "tracking"][attempt % 3]}`, {})).status;
  const allowed = await Promise.all(Array.from({ length: 30 }, (_, attempt) => run(attempt)));
  assert.ok(allowed.every((status) => status === 200 || status === 503), allowed.join(" "));
  assert.deepEqual([await run(0), await run(1), await run(2)], [429, 429, 429]);
  const { body } = await visitor.post("/api/lab/race", {});
  assert.ok(body.retryAfter > 0 && body.retryAfter <= 600);
});

test("notices experiment: the amount is the last paid order of the visitor, and never comes from the request", async () => {
  const visitor = new Visitor(store);
  await visitor.send("/api/shop");
  let yours: boolean | null = null;
  const amount = async (body: unknown = {}) => {
    for (let tries = 0; tries < 50; tries++) {
      const { status, body: run } = await visitor.post("/api/lab/notices", body);
      if (run.replayed) assert.equal(run.yourOrder, false);
      if (status === 200 && !run.replayed) {
        yours = run.yourOrder;
        assert.deepEqual([run.result.naive.cents, run.result.store.cents], [run.result.priceCents * 3, run.result.priceCents]);
        return run.result.priceCents;
      }
      await new Promise((ready) => setTimeout(ready, 200));
    }
    throw new Error("The lab stayed busy.");
  };
  const buy = async (items: { variant: string; quantity: number; seenPriceCents: number }[], outcome: "approve" | "decline" | null) => {
    const placed = await visitor.post("/api/orders", order({ items }));
    assert.equal(placed.status, 201);
    if (outcome) await visitor.post(`/api/orders/${placed.body.code}/pay`, { outcome });
  };
  const pen = { variant: "pen", quantity: 1, seenPriceCents: 2400 };
  assert.deepEqual([await amount(), yours], [5900, false]);
  await buy([pen], null);
  assert.equal(await amount(), 5900);
  await buy([{ variant: "lamp", quantity: 1, seenPriceCents: 6800 }], "approve");
  assert.deepEqual([await amount({ priceCents: 1, items: [pen] }), yours], [6800, true]);
  const [mine, other] = await Promise.all([visitor.post("/api/lab/notices", {}), new Visitor(store).post("/api/lab/notices", {})]);
  for (const { body } of [mine, other]) assert.equal(body.yourOrder, body === mine.body && !body.replayed);
  await buy([pen], "decline");
  assert.equal(await amount(), 6800);
  await buy(["dripper", "filters", "mug-green"].map((variant, index) => ({ variant, quantity: 1, seenPriceCents: [3200, 900, 1800][index]! })), "approve");
  assert.equal(await amount(), 5900);
  await buy([{ ...pen, quantity: 2 }], "approve");
  assert.equal(await amount(), 4800);
});

test("signature: a notice needs one, and a flood of bad ones does not stop the good ones", async () => {
  const { visitor, code, id } = await withOrder();
  const { body, headers } = paidNotice(id);
  const send = (given: Record<string, string>, text = body) => visitor.send("/api/payments/notices", { method: "POST", body: text, headers: given });
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 32; attempt++) statuses.push((await send(attempt % 2 ? {} : { "stripe-signature": sign(body, "wrong") })).status);
  assert.deepEqual(statuses, [...Array(30).fill(400), 429, 429]);
  assert.equal((await visitor.send(`/api/orders/${code}`)).body.status, "awaiting");
  assert.equal((await send(headers)).status, 200);
  assert.equal((await visitor.send(`/api/orders/${code}`)).body.status, "paid");
});

test("an unknown order answers with an error so the provider sends again, and a reused payment is refused", async () => {
  const visitor = new Visitor(store);
  const unknown = paidNotice(randomUUID());
  assert.equal((await visitor.send("/api/payments/notices", { method: "POST", ...unknown })).status, 404);
  const [one, two] = [await withOrder(), await withOrder()];
  const [first, second] = [one, two].map(({ id }) => paidNotice(id, { payment: "pi_shared" }));
  assert.equal((await visitor.send("/api/payments/notices", { method: "POST", ...first! })).status, 200);
  assert.equal((await visitor.send("/api/payments/notices", { method: "POST", ...second! })).status, 409);
  assert.equal((await two.visitor.send(`/api/orders/${two.code}`)).body.status, "awaiting");
});

test("shops: one visitor cannot see or pay the order of another", async () => {
  const [one, two] = [await withOrder(), await withOrder()];
  assert.equal((await two.visitor.send(`/api/orders/${one.code}`)).status, 404);
  assert.equal((await two.visitor.post(`/api/orders/${one.code}/pay`, { outcome: "approve" })).status, 404);
  const { body } = await two.visitor.send("/api/receipt?after=0");
  assert.ok(body.lines.length > 0 && body.lines.every((line: { order: string }) => line.order === two.code));
});

test("cookie: knowing the shop id is not enough without the seal", async () => {
  const { visitor, code } = await withOrder();
  const thief = new Visitor(store);
  thief.cookie = `slow_desk_shop=${shopOf(visitor)}`;
  assert.equal((await thief.send(`/api/orders/${code}`)).status, 404);
  thief.cookie = `slow_desk_shop=${shopOf(visitor)}.${"A".repeat(43)}`;
  assert.equal((await thief.send(`/api/orders/${code}`)).status, 404);
});

test("expired shop: nothing of it is served, and the next purchase starts a new one", async () => {
  const { visitor, code } = await withOrder();
  const old = shopOf(visitor);
  await owner.query("update shop set expires_at = now() - interval '1 second' where id = $1", [old]);
  assert.equal((await visitor.send(`/api/orders/${code}`)).status, 404);
  assert.deepEqual((await visitor.send("/api/receipt?after=0")).body.lines, []);
  assert.equal((await visitor.send("/api/shop")).body.variants.find(({ id }: { id: string }) => id === "pen").available, 11);
  const next = await visitor.post("/api/orders", order());
  assert.equal(next.status, 201);
  assert.notEqual(shopOf(visitor), old);
  assert.equal((await visitor.send(`/api/orders/${next.body.code}`)).status, 200);
});

test("two tabs: looking creates nothing, both buy in the same shop, and a repeated click is one order", async () => {
  const visitor = new Visitor(store);
  const looked = await visitor.send("/api/shop");
  assert.match(looked.headers.getSetCookie()[0]!, /HttpOnly; SameSite=lax/i);
  const shopId = shopOf(visitor);
  assert.equal(await count("select count(*) from shop where id = $1", [shopId]), 0);
  assert.deepEqual((await visitor.send("/api/shop")).headers.getSetCookie(), []);
  const repeated = order();
  const replies = await Promise.all([visitor.post("/api/orders", order()), visitor.post("/api/orders", repeated), visitor.post("/api/orders", repeated)]);
  assert.ok(replies.every(({ status }) => status === 200 || status === 201));
  assert.equal(await count("select count(*) from orders where shop_id = $1", [shopId]), 2);
  assert.equal((await visitor.send("/api/shop")).body.variants.find(({ id }: { id: string }) => id === "pen").available, 9);
});

test("suggestions come with the shop, up to 4 for each of the 9 products", async () => {
  const { body } = await new Visitor(store).send("/api/shop");
  assert.deepEqual(body.learnedFrom, { orders: 300, generated: true });
  assert.equal(Object.keys(body.suggestions).length, 9);
  assert.deepEqual(body.suggestions.dripper[0], { product: "filters", reason: { kind: "fits", rule: "dripper" } });
  assert.ok(Object.values<unknown[]>(body.suggestions).every((list) => list.length === 4));
});

test("a purchase without a cookie still works and hands one out", async () => {
  const visitor = new Visitor(store);
  const placed = await visitor.post("/api/orders", order());
  assert.equal(placed.status, 201);
  assert.equal((await visitor.send(`/api/orders/${placed.body.code}`)).status, 200);
});

test("pages: without a cookie the database is not used, with one it has its own limit", async () => {
  const uses = () => count("select coalesce(sum(total), 0) as count from rate_limit where key like 'page:%'");
  const visitor = new Visitor(store);
  const before = await uses();
  assert.equal((await visitor.send("/")).status, 200);
  assert.equal(await uses(), before);
  await visitor.send("/api/shop");
  assert.equal((await visitor.send("/pt")).status, 200);
  assert.equal(await uses(), before + 1);
});

test("a malformed address is a 400, not a crash", async () => {
  const visitor = new Visitor(store);
  for (const path of ["/api/orders/%E0%A4%A", "/api/receipt?after=-1", "/api/receipt?after=%E0%A4%A"]) assert.equal((await visitor.send(path)).status, 400, path);
});
