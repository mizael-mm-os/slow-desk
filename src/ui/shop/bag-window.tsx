"use client";

import type { BagItem } from "@/contract";
import { Art } from "../art/art";
import { shelfOf, type OptionId, type ProductId } from "../catalog";
import { useCopy } from "../copy";
import { focusOn } from "../dom";
import { LessIcon, MoreIcon } from "../icons";
import { bagTotal, variantById } from "../state/bag";
import { productsIn } from "../state/suggest";
import { useShop, useStore } from "./shop-provider";
import { Suggestions } from "./suggestions";
import { Window } from "./window";

function BagLine({ item }: { item: BagItem }) {
  const copy = useCopy();
  const store = useStore();
  const variant = variantById(useShop().shop, item.variant);
  if (!variant) return null;
  const product = variant.product as ProductId;
  const label = copy.products[product].name + (variant.option ? `, ${copy.options[variant.option as OptionId].toLowerCase()}` : "");
  const full = variant.available <= item.quantity;
  return (
    <li>
      <span className={`mini ground-${shelfOf(product)}`}>
        <Art name={product} option={variant.option} />
      </span>
      <span>
        <b>{label}</b>
        <br />
        <span className="num">{copy.usd(item.seenPriceCents)}</span>
      </span>
      <span className="qty">
        <button
          type="button"
          aria-label={`${copy.less}: ${label}`}
          onClick={() => {
            store.changeQuantity(item.variant, -1);
            if (item.quantity === 1) void focusOn("bagh");
          }}
        >
          <LessIcon />
        </button>
        <span className="num">{item.quantity}</span>
        <button type="button" aria-label={`${copy.more}: ${label}`} aria-disabled={full ? true : undefined} onClick={full ? undefined : () => store.changeQuantity(item.variant, 1)}>
          <MoreIcon />
        </button>
      </span>
    </li>
  );
}

export function BagWindow() {
  const copy = useCopy();
  const store = useStore();
  const { bag, shop } = useShop();
  const total = copy.usd(bagTotal(bag));
  return (
    <Window id="bag" small focus="bagh" onClose={() => store.openWindow(null)}>
      <div className="bag">
        <h2 id="bagh" tabIndex={-1}>
          {copy.bag}
        </h2>
        {bag.length ? (
          <>
            <ul>
              {bag.map((item) => (
                <BagLine key={item.variant} item={item} />
              ))}
            </ul>
            <p className="tot">
              <span>{copy.total}</span>
              <span>{total}</span>
            </p>
            <p className="meta">{copy.hero.shipping}</p>
            <button type="button" className="btn" id="bagbuy" onClick={() => store.checkout()}>
              {copy.hero.buyNow(total)}
            </button>
            <Suggestions sources={productsIn(shop, bag)} focus="bagh" inBag />
          </>
        ) : (
          <>
            <p className="none">{copy.hero.empty}</p>
            <button
              type="button"
              className="btn"
              onClick={() => {
                store.refill();
                void focusOn("bagbuy");
              }}
            >
              {copy.hero.refill}
            </button>
          </>
        )}
      </div>
    </Window>
  );
}
