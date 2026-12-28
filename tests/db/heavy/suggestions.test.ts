import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { prepare, request } from "../support.ts";

const { db, owner, again, close } = await prepare("test_suggestions");
const { createOrder } = await import("../../../src/modules/orders.ts");
const { listVariants } = await import("../../../src/modules/shop.ts");
const { learn, nothingLearned, readSummary } = await import("../../../src/modules/suggestions/summary.ts");

after(close);

test("before the first calculation there are no suggestions, and the store sells", async () => {
  assert.deepEqual(await readSummary(db), nothingLearned());
  await createOrder(db, randomUUID(), request({ pen: 1 }));
});

test("the calculation fills every product, and running it again gives the same answer", async () => {
  assert.equal((await learn(owner)).orders, 300);
  const first = await readSummary(db);
  assert.equal(first.learnedFrom.orders, 300);
  assert.deepEqual(Object.keys(first.suggestions).sort(), [...new Set((await listVariants(db, null)).map(({ product }) => product))].sort());
  assert.ok(Object.values(first.suggestions).every((list) => list.length === 4));
  await Promise.all([learn(owner), learn(owner)]);
  assert.deepEqual(await readSummary(db), first);
  const { rows } = await owner.query("select count(*)::integer as total from history_order");
  assert.equal(rows[0].total, 300);
});

test("whoever reads during the calculation always finds a whole summary", async () => {
  const whole = await readSummary(db);
  let running = true;
  const work = (async () => {
    for (let round = 0; round < 5; round++) await learn(owner);
    running = false;
  })();
  let reads = 0;
  while (running) {
    assert.deepEqual(await readSummary(db), whole);
    reads++;
  }
  await work;
  assert.ok(reads > 5, String(reads));
});

test("orders of visitors do not change what is suggested", async () => {
  const before = await readSummary(db);
  for (let visitor = 0; visitor < 25; visitor++) await createOrder(db, randomUUID(), request({ tray: 1, lamp: 1 }));
  await learn(owner);
  assert.deepEqual(await readSummary(db), before);
});

test("the app role only reads the summary", async () => {
  const forbidden = [
    ...["suggestion", "suggestion_source", "product_rule", "history_order", "history_item"].flatMap((table) => [`delete from ${table}`, `insert into ${table} default values`]),
    "update suggestion set orders = 1",
    "update suggestion_source set orders = 1",
    "select * from history_order",
  ];
  for (const sql of forbidden) await assert.rejects(db.query(sql), /permission denied/, sql);
  await assert.rejects(learn(db), /permission denied/);
});

test("the database refuses a product that suggests itself or repeats", async () => {
  await assert.rejects(owner.query("update suggestion set suggests = product_id where product_id = 'pen' and position = 1"), /check constraint/);
  await assert.rejects(owner.query("update suggestion set suggests = 'refills' where product_id = 'pen' and position = 2"), /unique constraint/);
});

test("databases prepared at the same time do not trip over the shared role", async () => {
  const results = await Promise.allSettled(Array.from({ length: 12 }, () => again()));
  for (const result of results) assert.equal(result.status, "fulfilled", String((result as PromiseRejectedResult).reason));
});
