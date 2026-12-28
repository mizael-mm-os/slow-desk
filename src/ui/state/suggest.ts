import type { BagItem, ShopView, Suggestion } from "@/contract";
import { isProduct, type ProductId } from "../catalog";
import { productInBag, stockOf, variantById } from "./bag";

export type Hint = { product: ProductId; from: ProductId; reason: Suggestion["reason"] };

const MOST = 2;
const RANK = { fits: 0, together: 1, popular: 2 } as const;

export function hintsFor(shop: ShopView, bag: BagItem[], sources: ProductId[]): Hint[] {
  const hints = sources.flatMap((from) =>
    (shop.suggestions[from] ?? []).flatMap(({ product, reason }) =>
      isProduct(product) && !sources.includes(product) && stockOf(shop, product) > 0 && productInBag(shop, bag, product) === 0 ? [{ product, from, reason }] : [],
    ),
  );
  const ranked = hints.toSorted((one, other) => RANK[one.reason.kind] - RANK[other.reason.kind]);
  return ranked.filter((hint, index) => ranked.findIndex((other) => other.product === hint.product) === index).slice(0, MOST);
}

export function productsIn(shop: ShopView, bag: BagItem[]) {
  return [...new Set(bag.map((item) => variantById(shop, item.variant)?.product ?? ""))].filter(isProduct);
}
