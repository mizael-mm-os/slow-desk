"use client";

import { Art } from "../art/art";
import { useCopy } from "../copy";
import { Money } from "../lab/slips";
import { StoreHead } from "../lab/store-head";
import { useShop } from "../shop/shop-provider";
import { setPrice } from "../state/bag";
import { lastPaidCents } from "../state/paper";
import { isProved } from "./proof";
import { Verdict } from "./verdict";

function useNotices() {
  const { shop, paper, orders, labs, act } = useShop();
  const result = labs.notices.run?.result;
  const cents = result?.priceCents ?? lastPaidCents({ paper, orders }) ?? setPrice(shop);
  return { yours: labs.notices.run?.yourOrder ?? true, cents, served: result?.notices ?? [], shown: labs.notices.shown, act };
}

export function NoticeCaption({ index }: { index: number }) {
  const copy = useCopy();
  const { cents, served, yours } = useNotices();
  const notice = served[index];
  if (!notice) return null;
  return copy.tour.notices.caption({
    yours,
    price: copy.usd(cents),
    first: index === 0,
    last: index === served.length - 1,
    naive: notice.naive === "recorded",
    store: notice.store === "recorded",
    sales: served.slice(0, index + 1).filter((one) => one.naive === "recorded").length,
  });
}

function Till({ side }: { side: "naive" | "store" }) {
  const copy = useCopy();
  const { cents, served, shown } = useNotices();
  const seen = served.slice(0, shown);
  const sales = seen.filter((notice) => notice[side] === "recorded").length;
  const latest = seen.at(-1);
  const settled = useShop().labs.notices.stage === "done";
  return (
    <div className={`slip ${side === "naive" ? "bad" : "good"}${sales ? " on" : ""}`}>
      <StoreHead side={side} way={copy.lab.ways.notices[side]} />
      <p className="big" key={sales}>
        <Money cents={sales * cents} />
      </p>
      <p className="cap">{copy.lab.sales(sales)}</p>
      <ul className="rows">
        {copy.tour.notices.messages.map((label, index) => {
          const notice = seen[index];
          const counted = notice && notice[side] !== "recorded";
          return (
            <li key={label} className={notice ? (counted ? (index === shown - 1 && !settled ? "skip fresh" : "skip") : undefined) : "wait"}>
              <span>
                {label}
                <span className="roomy"> {copy.tour.notices.message}</span>
              </span>
              <span>{notice ? (counted ? copy.tour.notices.counted : `+${copy.usd(cents)}`) : ""}</span>
            </li>
          );
        })}
      </ul>
      {latest && latest[side] !== "recorded" && !settled ? (
        <span className="counted" key={shown} aria-hidden="true">
          {copy.tour.notices.counted}
        </span>
      ) : null}
    </div>
  );
}

export function NoticeScene() {
  const copy = useCopy();
  const state = useShop();
  const { cents, shown, act } = useNotices();
  const proved = isProved(state, "notices");
  const airborne = act !== null && shown <= act;
  const paper = (side: string) => (
    <span className={`flyer ${side}`} key={`${side}-${act}`} aria-hidden="true">
      <b>{copy.usd(cents)}</b>
      {copy.tour.notices.paid}
    </span>
  );
  return (
    <div className="scene" id="bench">
      <Till side="naive" />
      <div className="source">
        {proved ? (
          <Verdict name="notices" />
        ) : (
          <>
            <Art name="bank" />
            <b>{copy.tour.bank}</b>
          </>
        )}
        {airborne ? paper("to-naive") : null}
        {airborne ? paper("to-store") : null}
      </div>
      <Till side="store" />
    </div>
  );
}
