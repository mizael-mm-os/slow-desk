"use client";

import { BagWindow } from "./bag-window";
import { PayWindow } from "./pay-window";
import { ProductWindow } from "./product-window";
import { useShop } from "./shop-provider";

export function Windows() {
  const { window, said } = useShop();
  return (
    <>
      <div className="sr" role="status" id="say">
        {said}
      </div>
      {window?.kind === "product" ? <ProductWindow key={window.product} product={window.product} /> : null}
      {window?.kind === "bag" ? <BagWindow /> : null}
      {window?.kind === "pay" ? <PayWindow /> : null}
    </>
  );
}
