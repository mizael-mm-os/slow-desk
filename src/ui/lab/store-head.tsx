"use client";

import { useCopy } from "../copy";

export type Side = "naive" | "store";

const STRIPES = [0, 1, 2, 3, 4, 5, 6, 7];
const stripe = (index: number) => `M${index * 30} 0H${index * 30 + 30}V30A15 13 0 0 1 ${index * 30} 30Z`;

export function Awning() {
  return (
    <svg className="awning" viewBox="0 0 240 46" preserveAspectRatio="none" aria-hidden="true">
      {STRIPES.map((index) => (
        <path key={index} d={stripe(index)} fill={index % 2 ? "#fff6e2" : "currentColor"} />
      ))}
      <path d="M0 0H240V7H0Z" fill="#fff" opacity=".28" />
      <path d="M0 24H240V30A15 13 0 0 1 210 30A15 13 0 0 1 180 30A15 13 0 0 1 150 30A15 13 0 0 1 120 30A15 13 0 0 1 90 30A15 13 0 0 1 60 30A15 13 0 0 1 30 30A15 13 0 0 1 0 30Z" fill="#1b1430" opacity=".16" />
    </svg>
  );
}

export function Seal({ side }: { side: Side }) {
  return (
    <svg className={`seal ${side}`} viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="18" />
      <path d={side === "naive" ? "M13 13l14 14M27 13L13 27" : "M11.5 21l6 6 11.5-13.5"} />
    </svg>
  );
}

export function StoreHead({ side, way }: { side: Side; way?: string }) {
  const { lab } = useCopy();
  return (
    <header className={`front ${side}`}>
      <Awning />
      <Seal side={side} />
      <h3>
        {lab[side]}
        {side === "store" ? <small>{lab.here}</small> : null}
      </h3>
      {way ? <p className="way">{way}</p> : null}
    </header>
  );
}
