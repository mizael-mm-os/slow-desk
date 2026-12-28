"use client";

import type { ReactNode } from "react";
import type { ProductId } from "../catalog";
import { stockOf, variantsOf } from "../state/bag";
import { useShop, useStore } from "./shop-provider";
import { StockText } from "./stock-text";

export function ShelfItem({ product, children }: { product: ProductId; children: ReactNode }) {
  const store = useStore();
  const { shop } = useShop();
  const left = stockOf(shop, product);
  const variants = variantsOf(shop, product);
  return (
    <button type="button" className={left || variants.some((variant) => variant.heldForYou) ? "item" : "item out"} id={`i-${product}`} aria-haspopup="dialog" onClick={() => store.openWindow({ kind: "product", product })}>
      {children}
      {left < 2 ? <span className="left"><StockText variants={variants} /></span> : null}
    </button>
  );
}
