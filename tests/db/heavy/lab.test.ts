import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { LabName } from "../../../src/contract.ts";
import { prepare } from "../support.ts";

const { db, close } = await prepare("test_lab", { lab: true });
const { lastUnit, repeatedNotices, trackingDown } = await import("../../../src/modules/lab/experiments.ts");
const { warmLab } = await import("../../../src/modules/lab/warm-up.ts");
const { runLab } = await import("../../../src/modules/lab/run.ts");

after(close);

const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function fresh<T>(lab: LabName, experiment: (own: typeof db, signal: AbortSignal) => Promise<T>) {
  for (let tries = 0; tries < 20; tries++) {
    const run = await runLab(db, lab, experiment);
    if (!run.replayed) return run;
    await new Promise((ready) => setTimeout(ready, 500));
  }
  throw new Error("The machine is too busy for a fresh run.");
}

async function leftovers() {
  const { rows } = await db.query(
    `select (select count(*) from shop) + (select count(*) from orders) + (select count(*) from report_entry)
       + (select count(*) from naive_stock) + (select count(*) from naive_sale) + (select count(*) from naive_ledger) + (select count(*) from naive_report) as total`,
  );
  return Number(rows[0].total);
}

test("nobody waits for a first result: the lab warms up alone, for real, and only once", async () => {
  await assert.rejects(runLab(db, "tracking", () => Promise.reject(Object.assign(new Error("lock"), { code: "55P03" }))), { code: "busy" });
  assert.equal(await warmLab(db, 10), true);
  const { rows } = await db.query("select runs, last_at is not null as ready from lab_counter order by lab");
  assert.deepEqual(rows, [{ runs: 1, ready: true }, { runs: 1, ready: true }, { runs: 1, ready: true }]);
  await warmLab(db, 10);
  assert.deepEqual((await db.query("select sum(runs)::integer as total from lab_counter")).rows, [{ total: 3 }]);
});

test("the same notice 3 times: the unprotected till records 3 sales, the store records 1", async (t) => {
  const times: number[] = [];
  for (let round = 0; round < 20; round++) {
    const { result } = await fresh("notices", (lab) => repeatedNotices(lab));
    assert.ok(result.notices.every(({ naive }) => naive === "recorded"));
    assert.deepEqual(result.naive, { sales: 3, cents: 17_700 });
    assert.deepEqual(result.store, { sales: 1, cents: 5_900 });
    assert.deepEqual(result.notices.map(({ number, store }) => [number, store]), [[1, "recorded"], [2, "ignored"], [3, "ignored"]]);
    for (const side of ["naiveMs", "storeMs"] as const) {
      const times = result.notices.map((notice) => notice[side]);
      assert.deepEqual(times, times.toSorted((a, b) => a - b));
      assert.ok(times.every((time) => time >= 0 && time <= result.ms + 20), `${times} of ${result.ms}`);
    }
    times.push(result.ms);
  }
  assert.equal(await leftovers(), 0);
  t.diagnostic(`20 rounds, median ${middle(times)} ms`);
});

test("tracking down: the unprotected shop loses 5, the store delivers 5 when it is back", async (t) => {
  const { result } = await fresh("tracking", trackingDown);
  assert.deepEqual(result.naive, { measured: 0, lost: 5, reportCents: 0 });
  assert.deepEqual(result.storeDown, { waiting: 5, measured: 0, reportCents: 0 });
  assert.deepEqual(result.storeBack, { waiting: 0, attempts: 10, measured: 5, reportCents: result.tillCents });
  assert.equal(result.tillCents, 29_500);
  const { downMs, backMs, salesMs, naiveSends, storeSends } = result.timeline;
  assert.equal(salesMs.length, 5);
  assert.ok(salesMs.every((time, index) => time >= (salesMs[index - 1] ?? downMs) && time <= backMs));
  assert.deepEqual(naiveSends.map(({ sale, arrived }) => [sale, arrived]), [1, 2, 3, 4, 5].map((sale) => [sale, false]));
  for (const phase of [storeSends.filter(({ atMs }) => atMs <= backMs), storeSends.filter(({ atMs }) => atMs > backMs)]) assert.deepEqual(phase.map(({ sale }) => sale).sort(), [1, 2, 3, 4, 5]);
  assert.ok(storeSends.every(({ atMs, arrived }) => arrived === atMs > backMs && atMs <= result.ms));
  t.diagnostic(`${result.ms} ms`);
});

test("only one experiment runs at a time, and the others get the last full result", async () => {
  const results = await Promise.allSettled([runLab(db, "race", lastUnit), runLab(db, "race", lastUnit), runLab(db, "notices", (lab) => repeatedNotices(lab))]);
  const fresh = results.filter((result) => result.status === "fulfilled" && !result.value.replayed);
  assert.equal(fresh.length, 1);
  for (const result of results) {
    if (result.status === "rejected") assert.equal(result.reason.code, "busy");
    else if (result.value.replayed) assert.ok(Date.parse(result.value.at) < Date.now() && result.value.run > 0);
  }
  const [first, second] = await Promise.all([runLab(db, "notices", (lab) => repeatedNotices(lab)), runLab(db, "notices", (lab) => repeatedNotices(lab))]);
  assert.deepEqual([first.replayed, second.replayed].sort(), [false, true]);
  const replayed = first.replayed ? first : second;
  assert.deepEqual(replayed.result.store, { sales: 1, cents: 5_900 });
  await runLab(db, "notices", (lab) => repeatedNotices(lab));
});

test("the notices use the units that were bought, and a replayed result keeps its own amount", async () => {
  const lamp = await fresh("notices", (lab) => repeatedNotices(lab, [{ variant: "lamp", quantity: 1 }]));
  assert.equal(lamp.result.priceCents, 6800);
  assert.deepEqual([lamp.result.naive.cents, lamp.result.store.cents], [20_400, 6800]);
  const [, replayed] = await Promise.all([
    runLab(db, "race", lastUnit),
    new Promise((ready) => setTimeout(ready, 100)).then(() => runLab(db, "notices", (lab) => repeatedNotices(lab))),
  ]);
  assert.equal(replayed.replayed, true);
  assert.deepEqual(replayed.result, lamp.result);
});

test("past the deadline, or tired of waiting for the database, the last real result comes back marked as replayed", async () => {
  const real = await fresh("race", lastUnit);
  const slow = (_: unknown, signal: AbortSignal) => new Promise<never>((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  const waiting = (code: string) => () => Promise.reject(Object.assign(new Error("waiting"), { code }));
  const tired = () => Promise.reject(new Error("timeout exceeded when trying to connect"));
  for (const experiment of [slow, waiting("55P03"), waiting("57014"), tired]) {
    const answer = await runLab(db, "race", experiment as typeof lastUnit, 200);
    assert.deepEqual(answer, { ...real, replayed: true });
  }
  const taken = await Promise.all(Array.from({ length: 8 }, () => db.connect()));
  const start = performance.now();
  const answer = await runLab(db, "race", lastUnit, 200).finally(() => taken.forEach((connection) => connection.release()));
  assert.deepEqual(answer, { ...real, replayed: true });
  assert.ok(performance.now() - start < 3000);
  assert.equal((await fresh("race", lastUnit)).replayed, false);
  assert.equal(await leftovers(), 0);
});

test("a failed experiment frees the lab and leaves nothing behind", async () => {
  await assert.rejects(runLab(db, "race", async (lab, signal) => {
    await lastUnit(lab, signal);
    throw new Error("broken on purpose");
  }), /broken on purpose/);
  assert.equal(await leftovers(), 0);
  await runLab(db, "notices", (lab) => repeatedNotices(lab));
});
