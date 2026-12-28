import type { PastOrder } from "./learn.ts";

export const HISTORY_SEED = 20261227;
export const HISTORY_ORDERS = 300;

const HISTORY_DAYS = 120;
const CHANCE_OF_PAIR = 0.4;

const appeal: [product: string, weight: number][] = [
  ["dripper", 9], ["filters", 13], ["mug", 14], ["notebook", 13], ["pen", 10], ["refills", 9], ["lamp", 8], ["timer", 7], ["tray", 9],
];

export const PLANTED: [product: string, brings: string][] = [["mug", "dripper"], ["notebook", "pen"], ["lamp", "timer"], ["filters", "dripper"]];

export function randomFrom(seed: number) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

type World = { seed: number; orders: number; planted: boolean };

export function generateHistory({ seed, orders, planted }: World): PastOrder[] {
  const random = randomFrom(seed);
  const weight = appeal.reduce((sum, [, value]) => sum + value, 0);
  const pick = () => {
    let left = random() * weight;
    for (const [product, value] of appeal) if ((left -= value) < 0) return product;
    return appeal[0]![0];
  };
  return Array.from({ length: orders }, () => {
    const basket = new Set([pick()]);
    if (random() < 0.4) basket.add(pick());
    if (planted) for (const [product, brings] of PLANTED) if (basket.has(product) && random() < CHANCE_OF_PAIR) basket.add(brings);
    if (random() < 0.15) basket.add(pick());
    return { daysAgo: Math.floor(random() * HISTORY_DAYS), products: [...basket] };
  });
}
