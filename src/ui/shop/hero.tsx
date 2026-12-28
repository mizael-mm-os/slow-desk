"use client";

import { Art } from "../art/art";
import type { ProductId } from "../catalog";
import { useCopy } from "../copy";
import { focusOn } from "../dom";
import { bagCount, bagTotal, isSet, productInBag, variantById } from "../state/bag";
import { Coach } from "../tour/coach";
import { Trail } from "../tour/trail";
import { ProblemNote, WaitingNote } from "./notes";
import { useShop, useStore } from "./shop-provider";

export function Hero() {
  const copy = useCopy();
  const store = useStore();
  const { shop, bag, busy, waiting, orders, problem, tour, window, ideas } = useShop();
  const lines = bag.flatMap((item) => {
    const variant = variantById(shop, item.variant);
    return variant ? [{ id: variant.id, product: variant.product as ProductId, option: variant.option }] : [];
  });
  const full = bagCount(bag) > 0;
  const whole = isSet(shop, bag);
  const price = copy.usd(bagTotal(bag));
  const products = [...new Set(lines.map((line) => line.product))].map((product) => {
    const times = productInBag(shop, bag, product);
    return copy.products[product].name + (times > 1 ? ` x${times}` : "");
  });
  const names = products.length < 2 ? products.join("") : `${products.slice(0, -1).join(", ")}${copy.and}${products.at(-1)}`;
  const shown = full ? lines.slice(0, 3) : [{ id: "mug", product: "mug" as const, option: "green" }];
  const label = busy === "paying" ? copy.hero.printing : busy === "waiting" ? copy.hero.waiting : whole ? copy.hero.buySet(price) : copy.hero.buyNow(price);
  const order = waiting ? orders[waiting] : undefined;
  return (
    <section className={tour ? "top hero touring ground-brew" : "top hero ground-brew"}>
      {tour ? <Trail /> : null}
      <div>
        <h1>{copy.hero.title}</h1>
        <p className="say">{full && !whole ? copy.hero.sayOther : copy.hero.say}</p>
        <div className="row">
          {full || busy ? (
            <button type="button" className={tour && !busy && !window ? "btn ringed" : "btn"} id="buy" key="buy" aria-disabled={busy ? true : undefined} aria-haspopup="dialog" onClick={() => store.checkout()}>
              {label}
            </button>
          ) : (
            <button
              type="button"
              className="btn"
              id="refill"
              key="refill"
              onClick={() => {
                store.refill();
                void focusOn("buy");
              }}
            >
              {copy.hero.refill}
            </button>
          )}
          {busy || !full ? null : (
            <button type="button" className="link" id="edit" aria-haspopup="dialog" onClick={() => store.openWindow({ kind: "bag" })}>
              {copy.hero.edit}
            </button>
          )}
        </div>
        {tour && full && !problem && busy !== "waiting" ? <Coach>{busy ? copy.tour.coach.paying : copy.tour.coach.buy}</Coach> : null}
        <noscript>
          <p className="what">{copy.hero.noScript}</p>
        </noscript>
        {busy === "waiting" ? <WaitingNote until={order?.heldUntil ?? null} /> : null}
        {problem?.where === "shop" ? <ProblemNote problem={problem} /> : null}
        {ideas && !busy ? (
          <div className="note ideas" id="ideas" tabIndex={-1}>
            <b>{copy.tour.finale.ideasTitle}</b>
            <ul>
              {copy.tour.finale.ideas.map((idea) => (
                <li key={idea}>{idea}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="what bagged">{full ? `${names}. ${copy.hero.shipping}` : copy.hero.empty}</p>
        {tour || busy ? null : (
          <button type="button" className="link rewatch" onClick={() => store.startTour()}>
            {copy.tour.again}
          </button>
        )}
      </div>
      {whole ? (
        <div className="art">
          <Art name="set" option={lines.find((line) => line.product === "mug")?.option} />
        </div>
      ) : (
        <div className="art many">
          {shown.map((line) => (
            <Art key={line.id} name={line.product} option={line.option} />
          ))}
        </div>
      )}
    </section>
  );
}
