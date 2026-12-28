"use client";

import type { Send } from "@/contract";
import { Art } from "../art/art";
import { useCopy } from "../copy";
import { Money } from "../lab/slips";
import { StoreHead } from "../lab/store-head";
import { useShop } from "../shop/shop-provider";
import { setPrice } from "../state/bag";
import { isProved } from "./proof";
import { Verdict } from "./verdict";

function useTracking() {
  const { labs, act, clock, shop } = useShop();
  const { run, stage } = labs.tracking;
  const result = run?.result;
  const time = !result || (stage !== "done" && !act) ? -1 : stage === "done" || act === 3 ? Infinity : clock;
  const each = result ? result.tillCents / result.sales : setPrice(shop);
  const until = (sends: Send[] | undefined) => sends?.filter((send) => send.atMs <= time) ?? [];
  const sold = result?.timeline.salesMs.filter((at) => at <= time).length ?? 0;
  const naive = until(result?.timeline.naiveSends);
  const store = until(result?.timeline.storeSends);
  return { act, stage, each, sold, naive, store, moving: act === 1 || act === 2 };
}

export function TrackingCaption({ act }: { act: number }) {
  const copy = useCopy();
  const { naive, each } = useTracking();
  return copy.tour.tracking.captions[act]?.(copy.usd(naive.filter((send) => send.arrived).length * each)) ?? null;
}

function Till({ side }: { side: "naive" | "store" }) {
  const copy = useCopy();
  const { each, sold, ...sends } = useTracking();
  const counted = sends[side].filter((send) => send.arrived).length;
  const missing = sold - counted;
  const { rows } = copy.lab;
  return (
    <div className={`slip ${side === "naive" ? "bad" : "good"}${(side === "naive" ? missing : counted) > 0 ? " on" : ""}`}>
      <StoreHead side={side} way={copy.lab.ways.tracking[side]} />
      <p className="big" key={counted}>
        <Money cents={counted * each} />
      </p>
      <p className="cap">
        {copy.lab.report}
        <b>{copy.lab.till(copy.usd(sold * each))}</b>
      </p>
      <ul className="rows">
        <li className="extra">
          <span>{rows.sold}</span>
          <span>{sold}</span>
        </li>
        <li>
          <span>{side === "naive" ? rows.lost : rows.waiting}</span>
          <span>{missing}</span>
        </li>
        <li>
          <span>{rows.measured}</span>
          <span>{counted}</span>
        </li>
      </ul>
    </div>
  );
}

function FlyingRecord({ side, send, cents }: { side: "naive" | "store"; send: Send; cents: number }) {
  const copy = useCopy();
  const way = send.arrived ? "arrives" : side === "naive" ? "drops" : "returns";
  return (
    <span className={`flyer from-${side} ${way}`} aria-hidden="true">
      <b>{copy.usd(cents)}</b>
      {send.arrived ? copy.tour.notices.paid : side === "naive" ? copy.tour.tracking.lost : copy.lab.waiting}
    </span>
  );
}

export function TrackingScene() {
  const copy = useCopy();
  const state = useShop();
  const { act, stage, each, naive, store, moving } = useTracking();
  const proved = isProved(state, "tracking");
  const down = act === 0 || act === 1;
  return (
    <div className="scene" id="bench">
      <Till side="naive" />
      <div className="source">
        {proved ? (
          <Verdict name="tracking" />
        ) : (
          <div className={down ? "gadget down" : "gadget"}>
            <Art name="plug" />
            <b>{copy.tour.tracking.tool}</b>
            {stage === "run" && act !== null ? <span className={down ? "sign off" : "sign"}>{down ? copy.tour.tracking.off : copy.tour.tracking.on}</span> : null}
          </div>
        )}
        {moving ? naive.map((send, index) => <FlyingRecord key={`naive-${index}`} side="naive" send={send} cents={each} />) : null}
        {moving ? store.map((send, index) => <FlyingRecord key={`store-${index}`} side="store" send={send} cents={each} />) : null}
      </div>
      <Till side="store" />
    </div>
  );
}
