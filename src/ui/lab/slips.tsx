"use client";

import type { ReactNode } from "react";
import type { LabName } from "@/contract";
import { useCopy } from "../copy";
import { useShop } from "../shop/shop-provider";
import type { Labs } from "../state/types";
import { Crowd, Fate, type Seat } from "./crowd";
import { StoreHead, type Side } from "./store-head";

type Row = { label: string; value: ReactNode; tone?: "wait" | "skip" };

function Slip({ name, side, lit, big, caption, children }: { name: LabName; side: Side; lit: boolean; big: ReactNode; caption: ReactNode; children: ReactNode }) {
  const copy = useCopy();
  return (
    <div className={`slip ${side === "naive" ? "bad" : "good"}${lit ? " on" : ""}`}>
      <StoreHead side={side} way={copy.lab.ways[name][side]} />
      <p className="big">{big}</p>
      <p className="cap">{caption}</p>
      {children}
    </div>
  );
}

function Rows({ rows }: { rows: Row[] }) {
  return (
    <ul className="rows">
      {rows.map(({ label, value, tone }) => (
        <li key={label} className={tone}>
          <span>{tone === "skip" ? <s>{label}</s> : label}</span>
          <span>{value}</span>
        </li>
      ))}
    </ul>
  );
}

export function Money({ cents }: { cents: number }) {
  const copy = useCopy();
  return (
    <>
      {copy.prefix === "$" ? "$" : <small>{copy.prefix}</small>}
      {copy.usd(cents).replace(copy.prefix, "").trim()}
    </>
  );
}

function NoticeSlips({ lab }: { lab: Labs["notices"] }) {
  const copy = useCopy();
  const result = lab.run?.result;
  const seen = result?.notices.slice(0, lab.shown) ?? [];
  return (["naive", "store"] as const).map((side) => {
    const sales = seen.filter((notice) => notice[side] === "recorded").length;
    const whole = result && seen.length === result.notices.length;
    const cents = whole ? result[side].cents : sales * (result?.priceCents ?? 0);
    const rows = [0, 1, 2].map((index): Row => {
      const notice = seen[index];
      const label = copy.lab.notice(index + 1);
      if (!notice) return { label, value: copy.lab.waiting, tone: "wait" };
      if (notice[side] === "recorded") return { label, value: `+${copy.usd(result?.priceCents ?? 0)}` };
      return { label, value: copy.lab.ignored, tone: "skip" };
    });
    return (
      <Slip key={side} name="notices" side={side} lit={sales > 0} big={<Money cents={cents} />} caption={seen.length ? copy.lab.sales(whole ? result[side].sales : sales) : copy.lab.notYet}>
        <Rows rows={rows} />
      </Slip>
    );
  });
}

function RaceSlips({ lab }: { lab: Labs["race"] }) {
  const copy = useCopy();
  const { you } = useShop();
  const result = lab.run?.result;
  const size = result?.buyers ?? 50;
  const visible = (index: number) => (index * 17) % size < lab.shown;
  const seats = (buyers: Seat[] | undefined): Seat[] => Array.from({ length: size }, (_, index) => (visible(index) ? (buyers?.[index] ?? "empty") : "empty"));
  const naive = seats(result?.naive.buyers);
  const store = seats(result?.store.buyers);
  const done = Boolean(result) && lab.shown >= size;
  const sold = done && result ? result.naive.sold : naive.filter((seat) => seat === "got" || seat === "paid_for_nothing").length;
  const kept = done && result ? result.store.sold : store.filter((seat) => seat === "got").length;
  return (
    <>
      <Slip name="race" side="naive" lit={sold > 1} big={sold} caption={done ? copy.lab.oversold(sold) : copy.lab.shelf}>
        <div className="people">
          <Crowd seats={naive} />
          {done && !lab.run?.replayed ? <Fate seat={naive[you]} naive /> : <p className="dots">{copy.lab.dots}</p>}
        </div>
      </Slip>
      <Slip name="race" side="store" lit={done} big={kept} caption={done ? copy.lab.refused(store.filter((seat) => seat === "refused").length) : copy.lab.shelf}>
        <div className="people">
          <Crowd seats={store} />
          {done && !lab.run?.replayed ? <Fate seat={store[you]} /> : <p className="dots">{copy.lab.dots}</p>}
        </div>
      </Slip>
    </>
  );
}

function TrackingSlips({ lab }: { lab: Labs["tracking"] }) {
  const copy = useCopy();
  const result = lab.run?.result;
  const { rows } = copy.lab;
  const share = (value: number, shown: number) => (result ? Math.round((value * Math.min(shown, result.sales)) / result.sales) : 0);
  const sold = share(result?.sales ?? 0, lab.shown);
  const till = share(result?.tillCents ?? 0, lab.shown);
  const back = lab.back > 0 && result ? result.storeBack : null;
  const measured = back ? share(back.measured, lab.back) : share(result?.storeDown.measured ?? 0, lab.shown);
  const waiting = back ? sold - measured : share(result?.storeDown.waiting ?? 0, lab.shown);
  const report = back ? share(back.reportCents, lab.back) : share(result?.storeDown.reportCents ?? 0, lab.shown);
  const caption = (
    <>
      {copy.lab.report}
      <b>{copy.lab.till(copy.usd(till))}</b>
    </>
  );
  return (
    <>
      <Slip name="tracking" side="naive" lit={share(result?.naive.lost ?? 0, lab.shown) > 0} big={<Money cents={share(result?.naive.reportCents ?? 0, lab.shown)} />} caption={caption}>
        <Rows
          rows={[
            { label: rows.sold, value: sold },
            { label: rows.lost, value: share(result?.naive.lost ?? 0, lab.shown) },
            { label: rows.measured, value: share(result?.naive.measured ?? 0, lab.shown) },
          ]}
        />
      </Slip>
      <Slip name="tracking" side="store" lit={measured > 0} big={<Money cents={report} />} caption={caption}>
        <Rows
          rows={[
            { label: rows.sold, value: sold },
            { label: rows.waiting, value: waiting },
            { label: rows.measured, value: measured },
          ]}
        />
      </Slip>
    </>
  );
}

export function Slips({ name }: { name: LabName }) {
  const { labs } = useShop();
  if (name === "notices") return <NoticeSlips lab={labs.notices} />;
  if (name === "race") return <RaceSlips lab={labs.race} />;
  return <TrackingSlips lab={labs.tracking} />;
}
