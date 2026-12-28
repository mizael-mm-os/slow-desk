import assert from "node:assert/strict";
import { after, test } from "node:test";
import { prepare } from "../support.ts";

const { db, close } = await prepare("test_lab_race", { lab: true });
const { lastUnit } = await import("../../../src/modules/lab/experiments.ts");
const { runLab } = await import("../../../src/modules/lab/run.ts");

after(close);

const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

test("50 buyers, 1 lamp: the store always sells 1, the unprotected shop sells more in at least 19 of 20 rounds", async (t) => {
  const sold: number[] = [];
  const naiveMs: number[] = [];
  const storeMs: number[] = [];
  for (let round = 0; round < 20; round++) {
    const { result, replayed } = await runLab(db, "race", lastUnit);
    if (replayed) {
      round--;
      continue;
    }
    assert.equal(result.store.sold, 1);
    assert.equal(result.store.buyers.filter((buyer) => buyer === "got").length, 1);
    assert.equal(result.naive.buyers.filter((buyer) => buyer === "got").length, 1);
    assert.equal(result.naive.buyers.filter((buyer) => buyer !== "refused").length, result.naive.sold);
    for (const { times, buyers, ms } of [result.naive, result.store]) {
      assert.equal(times.length, buyers.length);
      assert.ok(times.every(([arrived, answered]) => arrived >= 0 && answered >= arrived && answered <= ms + 1));
    }
    assert.ok(result.naive.times.every(([arrived, answered], buyer) => result.naive.buyers[buyer] === "refused" || answered - arrived >= result.pauseMs - 2));
    assert.ok(JSON.stringify(result).length < 5000);
    sold.push(result.naive.sold);
    naiveMs.push(result.naive.ms);
    storeMs.push(result.store.ms);
  }
  assert.ok(sold.filter((units) => units > 1).length >= 19, `sold per round: ${sold.join(", ")}`);
  t.diagnostic(`unprotected sold per round: ${sold.join(", ")}`);
  t.diagnostic(`median ms: unprotected ${middle(naiveMs)}, store ${middle(storeMs)}`);
});
