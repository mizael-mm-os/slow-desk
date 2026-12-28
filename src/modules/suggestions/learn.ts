import type { Suggestion } from "../../contract.ts";

export const MOST_CANDIDATES = 4;
export const POPULAR_DAYS = 90;

const LARGEST_BASKET = 4;
const FEWEST_TOGETHER = 5;
const FEWEST_WITH_PRODUCT = 20;
const LEAST_SCORE = 2.5;
const LEAST_RATIO = 1.3;

export type PastOrder = { daysAgo: number; products: string[] };
export type Rule = { product: string; suggests: string; rule: string };
export type Pair = { product: string; suggests: string; orders: number; of: number; score: number };

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function countBy(orders: PastOrder[]) {
  const counts = new Map<string, number>();
  for (const { products } of orders) for (const product of new Set(products)) counts.set(product, (counts.get(product) ?? 0) + 1);
  return counts;
}

const both = (orders: PastOrder[], one: string, other: string) => orders.filter(({ products }) => products.includes(one) && products.includes(other)).length;

export function learnPairs(orders: PastOrder[]): Pair[] {
  const baskets = orders.map((order) => ({ ...order, products: [...new Set(order.products)] }));
  const usable = baskets.filter(({ products }) => products.length <= LARGEST_BASKET);
  const seen = countBy(usable);
  const everywhere = countBy(baskets);
  const units = [...seen.values()].reduce((sum, count) => sum + count, 0);
  const pairs: Pair[] = [];
  for (const [product, withProduct] of seen) {
    if (withProduct < FEWEST_WITH_PRODUCT) continue;
    const others = usable.filter(({ products }) => products.includes(product)).map(({ products }) => products.length - 1);
    for (const [suggests, count] of seen) {
      if (suggests === product) continue;
      const together = both(usable, product, suggests);
      const share = count / (units - withProduct);
      const byChance = others.reduce((sum, other) => sum + 1 - (1 - share) ** other, 0);
      const score = (together - byChance) / Math.sqrt(byChance + 1);
      if (together < FEWEST_TOGETHER || score < LEAST_SCORE || (together + 1) / (byChance + 1) < LEAST_RATIO) continue;
      pairs.push({ product, suggests, orders: both(baskets, product, suggests), of: everywhere.get(product)!, score });
    }
  }
  return pairs.sort((a, b) => byId(a.product, b.product) || b.score - a.score || byId(a.suggests, b.suggests));
}

function mostOrdered(orders: PastOrder[]): Suggestion[] {
  const recent = orders.filter(({ daysAgo }) => daysAgo < POPULAR_DAYS);
  return [...countBy(recent)]
    .sort(([a, one], [b, other]) => other - one || byId(a, b))
    .map(([product, count]) => ({ product, reason: { kind: "popular", orders: count, of: recent.length } }));
}

export function rank(products: string[], rules: Rule[], orders: PastOrder[]): Record<string, Suggestion[]> {
  const pairs = learnPairs(orders);
  const popular = mostOrdered(orders);
  return Object.fromEntries(
    products.map((product) => {
      const candidates: Suggestion[] = [
        ...rules
          .filter((rule) => rule.product === product)
          .sort((a, b) => byId(a.suggests, b.suggests))
          .map(({ suggests, rule }): Suggestion => ({ product: suggests, reason: { kind: "fits", rule } })),
        ...pairs
          .filter((pair) => pair.product === product)
          .map(({ suggests, orders: count, of }): Suggestion => ({ product: suggests, reason: { kind: "together", orders: count, of } })),
        ...popular,
      ];
      const taken = new Set([product]);
      const list = candidates.filter((candidate) => !taken.has(candidate.product) && taken.add(candidate.product));
      return [product, list.slice(0, MOST_CANDIDATES)];
    }),
  );
}
