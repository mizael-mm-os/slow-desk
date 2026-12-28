"use client";

import { Art } from "../art/art";
import { useCopy } from "../copy";
import { Crowd, Fate, type Seat } from "../lab/crowd";
import { StoreHead } from "../lab/store-head";
import { useShop } from "../shop/shop-provider";
import { isProved } from "./proof";
import { Verdict } from "./verdict";

const TURN = { naive: 1, store: 2 } as const;

function useSide(side: "naive" | "store") {
  const { labs, act, clock } = useShop();
  const { run, stage } = labs.race;
  const result = run?.result;
  const turn = TURN[side];
  const live = act === turn;
  const time = stage === "done" || (act !== null && act > turn) ? Infinity : live ? clock : -1;
  const size = result?.buyers ?? 50;
  const taken = result && side === "store" ? Math.min(...result.store.buyers.map((buyer, index) => (buyer === "refused" ? (result.store.times[index]?.[1] ?? Infinity) : Infinity))) : Infinity;
  const seats = Array.from({ length: size }, (_, index): Seat => {
    const [arrived, replied] = result?.[side].times[index] ?? [Infinity, Infinity];
    const answered = result?.[side].buyers[index] === "got" ? Math.min(replied, taken) : replied;
    if (time === Infinity || time >= answered) return result?.[side].buyers[index] ?? "empty";
    return time >= arrived ? "waiting" : "empty";
  });
  const winners = seats.flatMap((seat, index) => (seat === "got" || seat === "paid_for_nothing" ? [index] : []));
  return { seats, winners, live, ended: time === Infinity && result !== undefined };
}

export function RaceCaption({ act }: { act: number }) {
  const copy = useCopy();
  const refused = useShop().labs.race.run?.result.store.buyers.filter((buyer) => buyer === "refused").length ?? 0;
  return copy.tour.race.captions[act]?.(refused) ?? null;
}

function Till({ side }: { side: "naive" | "store" }) {
  const copy = useCopy();
  const { labs, you } = useShop();
  const { seats, winners, ended } = useSide(side);
  const refused = seats.filter((seat) => seat === "refused").length;
  const cheated = seats.filter((seat) => seat === "paid_for_nothing").length;
  return (
    <div className={`slip ${side === "naive" ? "bad" : "good"}${winners.length > (side === "naive" ? 1 : 0) ? " on" : ""}`}>
      <StoreHead side={side} way={copy.lab.ways.race[side]} />
      <p className="big" key={winners.length}>
        {winners.length}
      </p>
      <p className="cap">{copy.tour.race.sold(winners.length)}</p>
      <Crowd seats={seats} />
      {labs.race.stage === "done" && !labs.race.run?.replayed ? <Fate seat={seats[you]} naive={side === "naive"} /> : null}
      {side === "store" && refused > 0 && !ended ? (
        <span className="counted" aria-hidden="true">
          {copy.tour.race.soldOut}
        </span>
      ) : null}
      {side === "naive" && cheated > 0 && ended ? <span className="sr">{copy.lab.oversold(winners.length)}</span> : null}
    </div>
  );
}

export function RaceScene() {
  const copy = useCopy();
  const state = useShop();
  const naive = useSide("naive");
  const store = useSide("store");
  const proved = isProved(state, "race");
  const gone = state.act === 1 ? naive.winners.length > 0 : store.winners.length > 0;
  return (
    <div className="scene" id="bench">
      <Till side="naive" />
      <div className="source">
        {proved ? (
          <Verdict name="race" />
        ) : (
          <>
            <span className={gone ? "shelf-lamp gone" : "shelf-lamp"}>
              <Art name="lamp" />
            </span>
            <b>{gone ? copy.lab.emptyShelf : copy.lab.shelf}</b>
            <span className="dots">{copy.lab.dots}</span>
          </>
        )}
        {[naive, store].map((side, index) =>
          side.live
            ? side.winners.map((seat) => (
                <span className={`flyer lamp ${index === 0 ? "to-naive" : "to-store"}`} key={`${index}-${seat}`} aria-hidden="true">
                  <Art name="lamp" />
                </span>
              ))
            : null,
        )}
      </div>
      <Till side="store" />
    </div>
  );
}
