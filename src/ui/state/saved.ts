import type { BagItem } from "@/contract";
import type { State } from "./types";

const BAG = "slow-desk-bag";
const VISIT = "slow-desk-visit-5";

export type Visit = Pick<State, "phase" | "view" | "open" | "waiting" | "attempt" | "orders" | "paper" | "last" | "labs" | "runs" | "finale" | "ideas" | "met" | "you">;

function read<T>(storage: () => Storage, key: string): T | null {
  try {
    const raw = storage().getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(storage: () => Storage, key: string, value: unknown) {
  try {
    storage().setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}

const isItem = (item: unknown): item is BagItem => {
  const { variant, quantity, seenPriceCents } = (item ?? {}) as Partial<BagItem>;
  return typeof variant === "string" && Number.isInteger(quantity) && Number(quantity) > 0 && Number.isInteger(seenPriceCents);
};

export const saved = {
  bag: () => {
    const bag = read<unknown>(() => localStorage, BAG);
    return Array.isArray(bag) && bag.every(isItem) ? bag : null;
  },
  visit: () => read<Visit>(() => sessionStorage, VISIT),
  keep: ({ bag, phase, view, open, waiting, attempt, orders, paper, last, labs, runs, finale, ideas, met, you }: State) => {
    write(() => localStorage, BAG, bag);
    write(() => sessionStorage, VISIT, { phase, view, open, waiting, attempt, orders, paper, last, labs, runs, finale, ideas, met, you } satisfies Visit);
  },
};
