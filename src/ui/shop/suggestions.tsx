"use client";

import { useRef } from "react";
import { Art } from "../art/art";
import { FIRST_CHOICE, shelfOf, type ProductId } from "../catalog";
import { useCopy } from "../copy";
import { focusOn } from "../dom";
import { Decision } from "../lab/decision";
import { firstVariant, variantsOf } from "../state/bag";
import { hintsFor, type Hint } from "../state/suggest";
import { useShop, useStore } from "./shop-provider";

function useReason(inBag: boolean) {
  const { suggest, products } = useCopy();
  return ({ reason, from }: Hint) => {
    if (reason.kind === "fits") return suggest.fits[from];
    if (reason.kind === "popular") return suggest.popular(reason.orders, reason.of);
    return inBag ? suggest.togetherWith(reason.orders, reason.of, products[from].name) : suggest.together(reason.orders, reason.of);
  };
}

export function Suggestions({ sources, focus, inBag = false }: { sources: ProductId[]; focus: string; inBag?: boolean }) {
  const copy = useCopy();
  const store = useStore();
  const { shop, bag, tour, finale, busy } = useShop();
  const card = useRef<HTMLDetailsElement>(null);
  const reasonOf = useReason(inBag);
  const hints = (tour && !finale) || busy ? [] : hintsFor(shop, bag, sources);
  if (!hints.length) return null;
  const popular = hints.every(({ reason }) => reason.kind === "popular");
  const counted = hints.some(({ reason }) => reason.kind !== "fits");
  return (
    <section className="pair" aria-label={popular ? copy.suggest.popularTitle : copy.suggest.title}>
      <h3>{popular ? copy.suggest.popularTitle : copy.suggest.title}</h3>
      {counted ? <p className="origin">{copy.suggest.origin(shop.learnedFrom.orders.toLocaleString(copy.htmlLang))}</p> : null}
      <ul>
        {hints.map((hint) => {
          const { product } = hint;
          const { name } = copy.products[product];
          return (
            <li key={product}>
              <span className={`mini ground-${shelfOf(product)}`}>
                <Art name={product} option={FIRST_CHOICE[product]} />
              </span>
              <span>
                <b>{name}</b> <span className="num">{copy.usd(variantsOf(shop, product)[0]?.priceCents ?? 0)}</span>
                <span className="why">{reasonOf(hint)}</span>
              </span>
              <button
                type="button"
                className="add"
                aria-label={`${copy.add}: ${name}`}
                onClick={() => {
                  const variant = firstVariant(shop, product, bag);
                  if (variant) store.addToBag(variant.id);
                  void focusOn(focus);
                }}
              >
                {copy.addShort}
              </button>
            </li>
          );
        })}
      </ul>
      <details
        className="reason"
        ref={card}
        onToggle={() => {
          if (card.current?.open) card.current.scrollIntoView({ block: "nearest" });
        }}
      >
        <summary>{copy.suggest.ask}</summary>
        <Decision name="suggestions" id="card-suggestions" />
      </details>
    </section>
  );
}
