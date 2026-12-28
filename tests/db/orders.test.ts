import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { initialVariants } from "../../src/modules/catalog.ts";
import { brokenStock, prepare, request } from "./support.ts";

const { db, owner, again, close } = await prepare("test_orders");
const { createOrder, getOrder, releaseExpiredHolds } = await import("../../src/modules/orders.ts");
const { pay } = await import("../../src/modules/payments/simulator.ts");
const { readReceipt } = await import("../../src/modules/receipt.ts");
const { listVariants, openShop, purgeShops } = await import("../../src/modules/shop.ts");

after(close);

const count = async (sql: string, values: unknown[] = []) => Number((await owner.query(sql, values)).rows[0].count);
const refused = (code: string) => (error: { code?: string }) => error.code === code;

async function newShop() {
  const id = randomUUID();
  await openShop(db, id);
  return id;
}

test("running the migrations again changes nothing", async () => assert.deepEqual(await again(), []));

test("two tabs of a new visitor, 10 clicks at the same time: 1 shop and 1 order", async () => {
  const wanted = request({ pen: 1 });
  const shopId = randomUUID();
  const results = await Promise.all(Array.from({ length: 10 }, () => createOrder(db, shopId, wanted, "f".repeat(32))));
  assert.equal(new Set(results.map(({ shopId }) => shopId)).size, 1);
  assert.equal(new Set(results.map(({ order }) => order.id)).size, 1);
  assert.equal(results.filter(({ repeated }) => !repeated).length, 1);
  assert.equal(await count("select count(*) from orders where key = $1", [wanted.key]), 1);
});

test("the same key 10 times at the same time, in a known shop, is 1 order", async () => {
  const shopId = await newShop();
  const wanted = request({ lamp: 1 });
  const results = await Promise.all(Array.from({ length: 10 }, () => createOrder(db, shopId, wanted)));
  assert.equal(new Set(results.map(({ order }) => order.id)).size, 1);
  assert.equal(await count("select count(*) from orders where shop_id = $1", [shopId]), 1);
});

test("one missing item saves nothing, not even the new shop", async () => {
  const shops = await count("select count(*) from shop");
  await assert.rejects(createOrder(db, randomUUID(), request({ dripper: 1, lamp: 2 })), (error: { code: string; body: { variants: unknown[] } }) => error.code === "sold_out" && error.body.variants.length === 12);
  assert.equal(await count("select count(*) from shop"), shops);
  assert.equal(await brokenStock(db), 0);
});

test("a price that changed stops the order and shows the current prices", async () => {
  const shopId = await newShop();
  await owner.query("update variant set price_cents = 2500 where id = 'pen'");
  try {
    await assert.rejects(createOrder(db, shopId, request({ pen: 1 })), (error: { code: string; body: { variants: { id: string; priceCents: number }[] } }) => {
      assert.equal(error.code, "price_changed");
      assert.equal(error.body.variants.find(({ id }) => id === "pen")?.priceCents, 2500);
      return true;
    });
  } finally {
    await owner.query("update variant set price_cents = 2400 where id = 'pen'");
  }
  assert.equal(await count("select count(*) from orders where shop_id = $1", [shopId]), 0);
});

test("an unknown item is refused", async () => {
  await assert.rejects(createOrder(db, randomUUID(), { ...request({ pen: 1 }), items: [{ variant: "sofa", quantity: 1, seenPriceCents: 1 }] }), refused("invalid"));
});

test("an expired hold goes back to the shelf once, even with several cleaners", async () => {
  const shopId = await newShop();
  const { order } = await createOrder(db, shopId, request({ lamp: 1, pen: 2 }));
  await owner.query("update hold set expires_at = now() - interval '1 second' where order_id = $1", [order.id]);
  const released = await Promise.all([1, 2, 3].map(() => releaseExpiredHolds(db)));
  assert.equal(released.reduce((sum, value) => sum + value, 0), 1);
  assert.equal((await getOrder(db, shopId, order.code)).status, "expired");
  assert.equal((await listVariants(db, shopId)).find(({ id }) => id === "lamp")?.available, 1);
  assert.deepEqual((await readReceipt(db, shopId, 2)).lines.map(({ kind, count }) => [kind, count]), [["hold_released", 3]]);
  assert.equal(await brokenStock(db), 0);
});

test("shop A cannot read, pay or change shop B", async () => {
  const [a, b] = [await newShop(), await newShop()];
  const { order } = await createOrder(db, b, request({ lamp: 1 }));
  await assert.rejects(getOrder(db, a, order.code), refused("not_found"));
  await assert.rejects(getOrder(db, null, order.code), refused("not_found"));
  await assert.rejects(pay(db, a, order.code, "approve"), refused("not_found"));
  assert.deepEqual((await readReceipt(db, a, 0)).lines, []);
  assert.equal((await listVariants(db, a)).find(({ id }) => id === "lamp")?.available, 1);
  await assert.rejects(owner.query("insert into order_item (shop_id, order_id, variant_id, quantity, unit_cents) values ($1, $2, 'pen', 1, 1)", [a, order.id]), /foreign key/);
  await assert.rejects(owner.query("insert into hold (shop_id, order_id, expires_at, status) values ($1, $2, now(), 'released')", [a, order.id]), /foreign key/);
});

test("the app role cannot rewrite history, prices or other people's shops", async () => {
  const forbidden = [
    ...["ledger", "refund", "notice", "receipt_line"].flatMap((table) => [`delete from ${table}`, `update ${table} set shop_id = shop_id`]),
    "update variant set price_cents = 1",
    "update orders set total_cents = 1",
    "update stock set opening = 100",
    "update order_item set quantity = 1",
    "delete from orders",
    "delete from shop",
    "update shop set expires_at = now()",
    "truncate receipt_line",
    "create table mine (id integer)",
    "alter table orders disable trigger all",
  ];
  for (const sql of forbidden) await assert.rejects(db.query(sql), /permission denied|must be owner/, sql);
});

test("the shelf always adds up, even against the owner", async () => {
  await newShop();
  await assert.rejects(owner.query("update stock set available = available + 1"), /stock_always_adds_up/);
});

test("the 24-hour cleaning takes the expired shop whole and leaves the others", async () => {
  const [old, fresh] = [await newShop(), await newShop()];
  await createOrder(db, old, request({ pen: 1 }));
  await createOrder(db, fresh, request({ pen: 1 }));
  await owner.query("update shop set expires_at = now() - interval '1 second' where id = $1", [old]);
  assert.equal(await purgeShops(db), 1);
  for (const table of ["shop where id", "stock where shop_id", "orders where shop_id", "receipt_line where shop_id"]) {
    assert.equal(await count(`select count(*) from ${table} = $1`, [old]), 0, table);
    assert.ok((await count(`select count(*) from ${table} = $1`, [fresh])) > 0, table);
  }
});

test("an expired shop that was not cleaned yet gives way to a new one", async () => {
  const old = await newShop();
  await owner.query("update shop set expires_at = now() - interval '1 second' where id = $1", [old]);
  const { shopId } = await createOrder(db, old, request({ lamp: 1 }));
  assert.notEqual(shopId, old);
});

const minutesPass = async (minutes: number) => {
  await owner.query("update shop set last_active_at = last_active_at - make_interval(mins => $1)", [minutes]);
  await owner.query("update hold set expires_at = expires_at - make_interval(mins => $1) where status = 'active'", [minutes]);
  await owner.query("delete from rate_limit where window_start <= now() - make_interval(mins => 10 - $1)", [minutes]);
  await releaseExpiredHolds(db, 500);
};
const activeFrom = (address: string) => count("select count(*) from shop where address = $1", [address]);
const digest = () => randomUUID().replaceAll("-", "");

test("100 visitors in a row from the same address, at a normal pace, all buy", async () => {
  const [office, neighbour] = [digest(), digest()];
  const other = await createOrder(db, randomUUID(), request({ pen: 1 }), neighbour);
  for (let visitor = 1; visitor <= 100; visitor++) {
    const { shopId, order } = await createOrder(db, randomUUID(), request({ lamp: 1 }), office);
    await owner.query("update hold set status = 'used' where order_id = $1", [order.id]);
    assert.equal((await getOrder(db, shopId, order.code)).totalCents, 6800);
    if (visitor % 20 === 0) await minutesPass(10);
  }
  assert.equal(await activeFrom(office), 30);
  assert.equal(await count("select count(*) from shop where id = $1", [other.shopId]), 1);
});

test("a flood from one address is stopped, does not reach the others, and is free again within 10 minutes", async () => {
  const [flood, neighbour] = [digest(), digest()];
  const buy = (address: string) => createOrder(db, randomUUID(), request({ pen: 1 }), address);
  await owner.query("select pg_sleep(case when extract(epoch from now())::integer % 600 > 560 then 41 else 0 end)");
  await assert.rejects(createOrder(db, randomUUID(), request({ lamp: 2 }), flood), refused("sold_out"));
  for (let shop = 0; shop < 30; shop++) await buy(flood);
  await assert.rejects(buy(flood), (error: { code: string; body: { retryAfter: number } }) => error.code === "too_many" && error.body.retryAfter > 0 && error.body.retryAfter <= 600);
  await buy(neighbour);
  await minutesPass(10);
  const { rows } = await owner.query("select max(extract(epoch from expires_at - window_start))::integer as longest from rate_limit");
  assert.ok((rows[0].longest ?? 0) <= 600);
});

test("past 30 shops, only the oldest idle one of that address leaves, never one with an order in progress", async () => {
  const [office, neighbour] = [digest(), digest()];
  const old = await createOrder(db, randomUUID(), request({ pen: 1 }), neighbour);
  await owner.query("update hold set status = 'used' where order_id = $1", [old.order.id]);
  await owner.query("insert into shop (id, address) select gen_random_uuid(), $1 from generate_series(1, 26)", [office]);
  const make = async (idleMinutes: number) => {
    const id = randomUUID();
    await owner.query("insert into shop (id, address, last_active_at) values ($1, $2, now() - make_interval(mins => $3))", [id, office, idleMinutes]);
    await owner.query("insert into stock (shop_id, variant_id, opening, available) select $1, id, initial_stock, initial_stock from variant", [id]);
    return id;
  };
  const [idle, idler, holding, paying] = [await make(11), await make(20), await make(600), await make(600)];
  const inProgress = await createOrder(db, holding, request({ pen: 1 }), office);
  const paid = await createOrder(db, paying, request({ pen: 1 }), office);
  await owner.query("update hold set status = 'released' where order_id = $1", [paid.order.id]);
  await owner.query("insert into bank_notice (shop_id, order_id, key, payload) values ($1, $2, $3, '{}')", [paying, paid.order.id, randomUUID()]);
  await owner.query("update shop set last_active_at = now() - interval '10 hours' where id = any($1)", [[holding, paying, old.shopId]]);
  const stands = (id: string) => count("select count(*) from shop where id = $1", [id]);

  await createOrder(db, randomUUID(), request({ pen: 1 }), office);
  assert.deepEqual([await stands(idler), await stands(idle)], [0, 1]);
  await createOrder(db, randomUUID(), request({ pen: 1 }), office);
  assert.equal(await stands(idle), 0);
  await assert.rejects(createOrder(db, randomUUID(), request({ pen: 1 }), office), (error: { code: string; body: { retryAfter: number } }) => error.code === "busy" && error.body.retryAfter <= 600);
  assert.deepEqual([await stands(holding), await stands(paying), await stands(old.shopId)], [1, 1, 1]);
  assert.equal((await getOrder(db, holding, inProgress.order.code)).status, "awaiting");
  assert.equal(await activeFrom(office), 30);
});

test("a full store makes room by dropping the oldest idle shop, never one with an order in progress", async () => {
  await owner.query("delete from shop");
  await owner.query("insert into shop (id) select gen_random_uuid() from generate_series(1, 496)");
  const [idle, idler, ordering, paying] = [await newShop(), await newShop(), await newShop(), await newShop()];
  const { order } = await createOrder(db, ordering, request({ pen: 1 }));
  await owner.query("insert into bank_notice (shop_id, order_id, key, payload) select shop_id, id, 'x', '{}' from orders where id = $1", [order.id]);
  const paid = await createOrder(db, paying, request({ pen: 1 }));
  await owner.query("update hold set status = 'released' where order_id = $1", [paid.order.id]);
  await owner.query("insert into bank_notice (shop_id, order_id, key, payload) values ($1, $2, 'y', '{}')", [paying, paid.order.id]);
  const idleFor = (id: string, minutes: number) => owner.query("update shop set last_active_at = now() - make_interval(mins => $2) where id = $1", [id, minutes]);
  await idleFor(idle, 31);
  await idleFor(idler, 40);
  await idleFor(ordering, 600);
  await idleFor(paying, 600);
  const stands = (id: string) => count("select count(*) from shop where id = $1", [id]);

  await createOrder(db, randomUUID(), request({ pen: 1 }));
  assert.deepEqual([await stands(idler), await stands(idle)], [0, 1]);
  await createOrder(db, randomUUID(), request({ pen: 1 }));
  assert.equal(await stands(idle), 0);
  await assert.rejects(createOrder(db, randomUUID(), request({ pen: 1 })), refused("busy"));
  assert.deepEqual([await stands(ordering), await stands(paying)], [1, 1]);
  assert.equal(await count("select count(*) from shop"), 500);
});

test("what the visitor reserved is shown as theirs, with the time, and never as another visitor's", async () => {
  await owner.query("delete from shop");
  const shopId = await newShop();
  const lamp = async (id = shopId) => (await listVariants(db, id)).find((variant) => variant.id === "lamp")!;
  const { order } = await createOrder(db, shopId, request({ lamp: 1, pen: 2 }));
  await createOrder(db, shopId, request({ pen: 1 }));
  const { heldUntil } = await getOrder(db, shopId, order.code);
  assert.deepEqual([(await lamp()).available, (await lamp()).heldForYou, (await lamp()).heldUntil], [0, 1, heldUntil]);
  const pen = (await listVariants(db, shopId)).find((variant) => variant.id === "pen")!;
  assert.deepEqual([pen.available, pen.heldForYou, pen.heldUntil], [8, 3, heldUntil]);
  assert.deepEqual([(await lamp(await newShop())).heldForYou, (await lamp(await newShop())).heldUntil], [0, null]);
  await assert.rejects(createOrder(db, shopId, request({ lamp: 1 })), (error: { body: { variants: { id: string; heldForYou: number }[] } }) => error.body.variants.find(({ id }) => id === "lamp")?.heldForYou === 1);
  await owner.query("update hold set expires_at = now() - interval '1 second' where order_id = $1", [order.id]);
  await releaseExpiredHolds(db);
  assert.deepEqual([(await lamp()).available, (await lamp()).heldForYou, (await lamp()).heldUntil], [1, 0, null]);
});

test("the catalog in memory is the one in the database", async () => assert.deepEqual(await listVariants(db, null), initialVariants()));
