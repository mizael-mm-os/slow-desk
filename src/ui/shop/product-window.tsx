"use client";

import { useState } from "react";
import { Art } from "../art/art";
import { shelfOf, type OptionId, type ProductId } from "../catalog";
import { useCopy } from "../copy";
import { firstVariant, inBag, variantsOf } from "../state/bag";
import { useShop, useStore } from "./shop-provider";
import { StockText } from "./stock-text";
import { Suggestions } from "./suggestions";
import { Window } from "./window";

function Swatch({ option }: { option: OptionId }) {
  if (option !== "dots" && option !== "lines") return <span className={`sw look-${option}`} />;
  const path = option === "dots" ? "M6 6h0M11 6h0M16 6h0M6 11h0M11 11h0M16 11h0M6 16h0M11 16h0M16 16h0" : "M5 6h12M5 11h12M5 16h12";
  return (
    <svg className="sw grid" viewBox="0 0 22 22" aria-hidden="true">
      <path d={path} stroke="#f9d9d2" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function ProductWindow({ product }: { product: ProductId }) {
  const copy = useCopy();
  const store = useStore();
  const { shop, bag, busy } = useShop();
  const variants = variantsOf(shop, product);
  const [chosen, choose] = useState(() => firstVariant(shop, product)?.id);
  const [added, setAdded] = useState(false);
  const variant = variants.find((one) => one.id === chosen) ?? variants[0];
  if (!variant) return null;
  const text = copy.products[product];
  const free = variant.available - inBag(bag, variant.id);
  const openBag = () => store.openWindow({ kind: "bag" });
  const act = added ? copy.added : free < 1 ? copy.allIn : copy.add;
  return (
    <Window id="pd" focus="pdh" onClose={() => store.openWindow(null)}>
      <div className="pd">
        <div className={`view ground-${shelfOf(product)}`}>
          <Art name={product} option={variant.option} />
        </div>
        <div className="info">
          <h2 id="pdh" tabIndex={-1}>
            {text.name}
          </h2>
          <p className="price num">{copy.usd(variant.priceCents)}</p>
          <p className="desc">{text.about}</p>
          <p className="meta">{text.size}</p>
          {variants.length > 1 ? (
            <fieldset>
              <legend>{copy.pick[product]}</legend>
              <div className="opts">
                {variants.map((one) => (
                  <label key={one.id}>
                    <input
                      type="radio"
                      name="v"
                      value={one.id}
                      checked={one.id === variant.id}
                      onChange={() => {
                        choose(one.id);
                        setAdded(false);
                      }}
                    />
                    <Swatch option={one.option as OptionId} />
                    {copy.options[one.option as OptionId]}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <p className="stock"><StockText variants={[variant]} /></p>
          {variant.available ? (
            <div className="buyrow">
              <button
                type="button"
                className={added || free < 1 ? "btn alt" : "btn"}
                id="add"
                aria-disabled={busy ? true : undefined}
                onClick={added || free < 1 ? openBag : () => setAdded(store.addToBag(variant.id))}
              >
                {act}
              </button>
            </div>
          ) : null}
          <Suggestions sources={[product]} focus="pdh" />
        </div>
      </div>
    </Window>
  );
}
