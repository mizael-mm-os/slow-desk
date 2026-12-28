"use client";

import { useCopy } from "../copy";
import { useShop } from "../shop/shop-provider";

export type Seat = "empty" | "waiting" | "got" | "paid_for_nothing" | "refused";

const LOOK = { empty: "", waiting: "in", got: "ok", paid_for_nothing: "over", refused: "no" } as const;
const MARK = { empty: null, waiting: null, got: "M6 10.5l3 3 5.5-6.5", paid_for_nothing: "M7 7l6 6M13 7l-6 6", refused: "M6.5 10h7" } as const;

export function Fate({ seat, naive = false }: { seat: Seat | undefined; naive?: boolean }) {
  const { lab } = useCopy();
  if (seat !== "got" && seat !== "paid_for_nothing" && seat !== "refused") return null;
  return <p className={`fate ${LOOK[seat]}`}>{lab.fate[naive && seat === "refused" ? "lucky" : seat]}</p>;
}

export function Crowd({ seats }: { seats: Seat[] }) {
  const copy = useCopy();
  const { you, labs } = useShop();
  const place = labs.race.run?.replayed ? null : you;
  const refused = seats.filter((seat) => seat === "refused").length;
  const got = seats.filter((seat) => seat === "got" || seat === "paid_for_nothing").length;
  return (
    <div className="crowd" role="img" aria-label={copy.lab.crowd(got, seats.length, refused)}>
      {seats.map((seat, index) => (
        <span key={index} className={index === place ? "me" : undefined}>
          <svg className={LOOK[seat]} viewBox="0 0 20 20">
            <circle cx="10" cy="10" r={seat === "got" || seat === "paid_for_nothing" ? 9 : 8} />
            {MARK[seat] ? <path className={seat === "refused" ? undefined : "t"} d={MARK[seat]} /> : null}
          </svg>
          {index === place ? <b>{copy.lab.you}</b> : null}
        </span>
      ))}
    </div>
  );
}
