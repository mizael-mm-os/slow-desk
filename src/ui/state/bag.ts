import type { BagItem, ShopView, Variant } from "@/contract";
import { FIRST_CHOICE, SET, type ProductId } from "../catalog";

export const variantById = (shop: ShopView, id: string) => shop.variants.find((variant) => variant.id === id);
export const variantsOf = (shop: ShopView, product: ProductId) => shop.variants.filter((variant) => variant.product === product);
export const stockOf = (shop: ShopView, product: ProductId) => variantsOf(shop, product).reduce((sum, variant) => sum + variant.available, 0);
export const reachable = (variant: Variant | undefined) => (variant ? variant.available + variant.heldForYou : 0);
export const bagCount = (bag: BagItem[]) => bag.reduce((sum, item) => sum + item.quantity, 0);
export const bagTotal = (bag: BagItem[]) => bag.reduce((sum, item) => sum + item.quantity * item.seenPriceCents, 0);
export const inBag = (bag: BagItem[], variant: string) => bag.find((item) => item.variant === variant)?.quantity ?? 0;

export function productInBag(shop: ShopView, bag: BagItem[], product: ProductId) {
  return bag.reduce((sum, item) => sum + (variantById(shop, item.variant)?.product === product ? item.quantity : 0), 0);
}

export function firstVariant(shop: ShopView, product: ProductId, bag: BagItem[] = []): Variant | undefined {
  const all = variantsOf(shop, product);
  const free = (variant: Variant) => variant.available > inBag(bag, variant.id);
  const preferred = all.find((variant) => variant.option === (FIRST_CHOICE[product] ?? null));
  return preferred && free(preferred) ? preferred : (all.find(free) ?? preferred ?? all[0]);
}

export function setOf(shop: ShopView): BagItem[] {
  return SET.flatMap(({ product }) => {
    const variant = firstVariant(shop, product);
    return variant && variant.available > 0 ? [{ variant: variant.id, quantity: 1, seenPriceCents: variant.priceCents }] : [];
  });
}

export function setPrice(shop: ShopView) {
  return SET.reduce((sum, { product }) => sum + (variantsOf(shop, product)[0]?.priceCents ?? 0), 0);
}

export function isSet(shop: ShopView, bag: BagItem[]) {
  return bag.length === SET.length && SET.every(({ product }) => bag.some((item) => item.quantity === 1 && variantById(shop, item.variant)?.product === product));
}

export function shortItems(shop: ShopView, bag: BagItem[]) {
  return bag.filter((item) => item.quantity > (variantById(shop, item.variant)?.available ?? 0));
}

export function repricedItems(shop: ShopView, bag: BagItem[]) {
  return bag.filter((item) => variantById(shop, item.variant)?.priceCents !== item.seenPriceCents);
}

export function fitBag(shop: ShopView, bag: BagItem[]): BagItem[] {
  return bag.flatMap((item) => {
    const quantity = Math.min(item.quantity, variantById(shop, item.variant)?.available ?? 0);
    return quantity > 0 ? [{ ...item, quantity }] : [];
  });
}

export function repriceBag(shop: ShopView, bag: BagItem[]): BagItem[] {
  return bag.map((item) => ({ ...item, seenPriceCents: variantById(shop, item.variant)?.priceCents ?? item.seenPriceCents }));
}

export function mergeVariants(shop: ShopView, variants: Variant[]): ShopView {
  return { ...shop, variants: shop.variants.map((known) => variants.find((variant) => variant.id === known.id) ?? known) };
}
