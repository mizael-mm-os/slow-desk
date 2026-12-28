type Priced = { quantity: number; unitCents: number };

export function totalOf(items: Priced[]) {
  const total = items.reduce((sum, { quantity, unitCents }) => {
    if (!Number.isSafeInteger(quantity) || quantity < 1 || !Number.isSafeInteger(unitCents) || unitCents < 1) throw new RangeError("Quantity and price must be positive whole numbers.");
    return sum + quantity * unitCents;
  }, 0);
  if (!Number.isSafeInteger(total) || total < 1) throw new RangeError("Total out of range.");
  return total;
}

type Seen = { variant: string; seenPriceCents: number };

export function priceMoved(items: Seen[], prices: Map<string, number>) {
  return items.some(({ variant, seenPriceCents }) => prices.get(variant) !== seenPriceCents);
}
