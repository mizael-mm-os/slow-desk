import type { Query } from "../server/db.ts";

export type Units = { variant: string; quantity: number };

export function inLockOrder<T extends { variant: string }>(items: T[]) {
  return [...items].sort((a, b) => (a.variant < b.variant ? -1 : a.variant > b.variant ? 1 : 0));
}

export async function lockShelf(tx: Query, shopId: string, items: Units[]) {
  await tx.query(`select 1 from stock where shop_id = $1 and variant_id = any($2) order by variant_id collate "C" for update`, [shopId, items.map(({ variant }) => variant)]);
}

export async function setAside(tx: Query, shopId: string, items: Units[]) {
  for (const { variant, quantity } of inLockOrder(items)) {
    const { rowCount } = await tx.query(
      `update stock set available = available - $3, held = held + $3
       where shop_id = $1 and variant_id = $2 and available >= $3`,
      [shopId, variant, quantity],
    );
    if (!rowCount) return false;
  }
  return true;
}

async function move(tx: Query, shopId: string, items: Units[], to: "sold" | "available") {
  for (const { variant, quantity } of inLockOrder(items)) {
    await tx.query(`update stock set held = held - $3, ${to} = ${to} + $3 where shop_id = $1 and variant_id = $2`, [shopId, variant, quantity]);
  }
}

export const sell = (tx: Query, shopId: string, items: Units[]) => move(tx, shopId, items, "sold");
export const putBack = (tx: Query, shopId: string, items: Units[]) => move(tx, shopId, items, "available");

export const countUnits = (items: Units[]) => items.reduce((sum, { quantity }) => sum + quantity, 0);
