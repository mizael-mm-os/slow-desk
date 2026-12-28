"use client";

import { useCopy } from "../copy";
import { StoreHead, Seal, type Side } from "../lab/store-head";
import { useShop, useStore } from "../shop/shop-provider";
import { setPrice } from "../state/bag";
import { lastPaidCents } from "../state/paper";
import { Coach } from "./coach";
import { Trail } from "./trail";

function EmptyStore({ side }: { side: Side }) {
  const { tour } = useCopy();
  return (
    <div className={`slip arriving ${side === "naive" ? "bad" : "good"}`}>
      <StoreHead side={side} />
      <p className="habit">
        <Seal side={side} />
        {tour.meeting[side]}
      </p>
    </div>
  );
}

export function Meeting() {
  const copy = useCopy();
  const store = useStore();
  const { paper, orders, shop } = useShop();
  const price = copy.usd(lastPaidCents({ paper, orders }) ?? setPrice(shop));
  const { meeting } = copy.tour;
  const slip = (side: string) => (
    <span className={`flyer once ${side}`} aria-hidden="true">
      <b>{price}</b>
      {copy.tour.notices.paid}
    </span>
  );
  return (
    <section className="top stage tour meeting ground-brew">
      <Trail />
      <h2 id="lead" tabIndex={-1}>
        {meeting.title}
      </h2>
      <div className="scene" id="bench">
        <EmptyStore side="naive" />
        <div className="source">
          <span className="ticket">
            <b>{price}</b>
            {copy.tour.notices.paid}
          </span>
          {slip("to-naive")}
          {slip("to-store")}
        </div>
        <EmptyStore side="store" />
      </div>
      <div className="foothold">
        <div className="move">
          <button type="button" className="btn ringed" id="meet" onClick={() => store.meet()}>
            {meeting.go}
          </button>
          <Coach>{meeting.coach}</Coach>
        </div>
      </div>
    </section>
  );
}
