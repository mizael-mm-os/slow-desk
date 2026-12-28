import assert from "node:assert/strict";
import { test } from "node:test";
import type { Query } from "../../src/server/db.ts";
import { initialVariants } from "../../src/modules/catalog.ts";
import { generateHistory, HISTORY_ORDERS, HISTORY_SEED, PLANTED, randomFrom } from "../../src/modules/suggestions/history.ts";
import { learnPairs, rank, type PastOrder, type Rule } from "../../src/modules/suggestions/learn.ts";
import { nothingLearned } from "../../src/modules/suggestions/summary.ts";
import { suggestionShelf } from "../../src/server/suggestions.ts";

const SEEDS = 400;
const PRODUCTS = [...new Set(initialVariants().map(({ product }) => product))];
const RULES: Rule[] = [["dripper", "filters"], ["filters", "dripper"], ["pen", "refills"], ["refills", "pen"]].map(([product, suggests]) => ({ product: product!, suggests: suggests!, rule: product! }));

const name = (one: string, other: string) => [one, other].sort().join("+");
const planted = PLANTED.map(([one, other]) => name(one, other));

function visit(orders: number, withPairs: boolean) {
  let found = 0;
  let allFound = 0;
  let withStray = 0;
  let anything = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const pairs = new Set(learnPairs(generateHistory({ seed, orders, planted: withPairs })).map(({ product, suggests }) => name(product, suggests)));
    const hits = planted.filter((pair) => pairs.has(pair)).length;
    found += hits;
    if (hits === planted.length) allFound++;
    if (pairs.size > hits) withStray++;
    if (pairs.size) anything++;
  }
  return { found: found / SEEDS, allFound: allFound / SEEDS, withStray: withStray / SEEDS, anything: anything / SEEDS };
}

test("world 1: 40 orders teach nothing, even with planted pairs", (t) => {
  const world = visit(40, true);
  assert.equal(world.anything, 0);
  t.diagnostic(JSON.stringify(world));
});

test("world 2: 300 orders with 4 planted pairs show almost all of them", (t) => {
  const world = visit(300, true);
  assert.ok(world.found >= 3.8 && world.withStray <= 0.1, JSON.stringify(world));
  t.diagnostic(JSON.stringify(world));
});

test("world 3: 300 orders at random show almost nothing", (t) => {
  const world = visit(300, false);
  assert.ok(world.anything <= 0.15, JSON.stringify(world));
  t.diagnostic(JSON.stringify(world));
});

test("very large baskets do not tie everything to everything", () => {
  let invented = 0;
  for (let seed = 1; seed <= 50; seed++) {
    const random = randomFrom(seed);
    const orders = generateHistory({ seed, orders: 1000, planted: false }).map((order): PastOrder => (random() < 0.08 ? { ...order, products: PRODUCTS.toSorted(() => random() - 0.5).slice(0, 7) } : order));
    invented += learnPairs(orders).length;
  }
  assert.ok(invented / 50 < 1, `${invented / 50} pairs per world`);
});

test("order: the catalog rule, then learned pairs, then the most ordered", () => {
  const ranked = rank(PRODUCTS, RULES, generateHistory({ seed: HISTORY_SEED, orders: HISTORY_ORDERS, planted: true }));
  const place = { fits: 0, together: 1, popular: 2 };
  for (const [product, list] of Object.entries(ranked)) {
    assert.equal(list.length, 4);
    assert.equal(new Set([product, ...list.map((candidate) => candidate.product)]).size, 5, product);
    const places = list.map(({ reason }) => place[reason.kind]);
    assert.deepEqual(places, places.toSorted((a, b) => a - b), product);
  }
  assert.deepEqual(ranked.pen!.slice(0, 2).map(({ product, reason }) => [product, reason.kind]), [["refills", "fits"], ["notebook", "together"]]);
  assert.ok(ranked.tray!.every(({ reason }) => reason.kind === "popular"));
});

test("the numbers shown are the ones counted, and the most ordered looks at 90 days", () => {
  const history = generateHistory({ seed: HISTORY_SEED, orders: HISTORY_ORDERS, planted: true });
  const recent = history.filter(({ daysAgo }) => daysAgo < 90);
  assert.ok(recent.length < history.length);
  for (const [product, list] of Object.entries(rank(PRODUCTS, RULES, history))) {
    const withProduct = history.filter(({ products }) => products.includes(product));
    for (const { product: other, reason } of list) {
      if (reason.kind === "together") assert.deepEqual([reason.orders, reason.of], [withProduct.filter(({ products }) => products.includes(other)).length, withProduct.length]);
      if (reason.kind === "popular") assert.deepEqual([reason.orders, reason.of], [recent.filter(({ products }) => products.includes(other)).length, recent.length]);
    }
  }
  const edge = rank(["pen", "tray", "lamp"], [], [{ daysAgo: 89, products: ["tray"] }, { daysAgo: 90, products: ["lamp"] }]);
  assert.deepEqual(edge.pen, [{ product: "tray", reason: { kind: "popular", orders: 1, of: 1 } }]);
});

test("without any history, only the catalog rule remains", () => {
  const ranked = rank(PRODUCTS, RULES, []);
  assert.deepEqual(ranked.pen, [{ product: "refills", reason: { kind: "fits", rule: "pen" } }]);
  assert.deepEqual(ranked.lamp, []);
});

test("a broken or slow summary never holds the page, and the last good one stays", async () => {
  let mode: "good" | "broken" | "slow" = "broken";
  let reads = 0;
  let time = 0;
  const row = { product: "pen", suggests: "refills", kind: "fits", rule: "pen", orders: null, of: null, total: 300 };
  const db = { query: async (sql: string) => {
    if (!sql.includes("from suggestion")) return { rows: [] };
    reads++;
    if (mode === "broken") throw new Error("no summary");
    if (mode === "slow") return new Promise(() => undefined);
    return { rows: [row] };
  } } as unknown as Query;
  const current = suggestionShelf(() => db, () => time);
  assert.deepEqual(await current(), nothingLearned());
  await current();
  assert.equal(reads, 1);
  mode = "good";
  time += 10_000;
  const learned = await current();
  assert.deepEqual(learned, { suggestions: { pen: [{ product: "refills", reason: { kind: "fits", rule: "pen" } }] }, learnedFrom: { orders: 300, generated: true } });
  await Promise.all(Array.from({ length: 50 }, current));
  assert.equal(reads, 2);
  mode = "broken";
  time += 60_000;
  assert.deepEqual(await current(), learned);
  mode = "slow";
  time += 10_000;
  const start = performance.now();
  assert.deepEqual(await current(), learned);
  assert.ok(performance.now() - start < 1500);
});
