import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { brokenStock, prepare, request } from "../support.ts";

const { db, close } = await prepare("test_last_unit");
const { createOrder } = await import("../../../src/modules/orders.ts");
const { openShop } = await import("../../../src/modules/shop.ts");

after(close);

test("50 purchases of the last unit at the same time sell 1, in 20 rounds in a row", async (t) => {
  const times: number[] = [];
  for (let round = 0; round < 20; round++) {
    const shopId = randomUUID();
    await openShop(db, shopId);
    const start = performance.now();
    const results = await Promise.allSettled(Array.from({ length: 50 }, () => createOrder(db, shopId, request({ lamp: 1 }))));
    times.push(Math.round(performance.now() - start));
    assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1);
    for (const result of results) if (result.status === "rejected") assert.equal(result.reason.code, "sold_out");
    const { rows } = await db.query("select available, held, sold from stock where shop_id = $1 and variant_id = 'lamp'", [shopId]);
    assert.deepEqual(rows[0], { available: 0, held: 1, sold: 0 });
  }
  assert.equal(await brokenStock(db), 0);
  t.diagnostic(`ms per round: ${times.join(", ")}`);
});
