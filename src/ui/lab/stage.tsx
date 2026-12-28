"use client";

import type { LabName } from "@/contract";
import { Art } from "../art/art";
import { useCopy } from "../copy";
import { ProblemNote, ReplayedNote } from "../shop/notes";
import { useShop, useStore } from "../shop/shop-provider";
import { setPrice } from "../state/bag";
import { lastPaidCents } from "../state/paper";
import { LAB_ORDER } from "../state/store";
import { isNeutral } from "../tour/proof";
import { Decision } from "./decision";
import { Slips } from "./slips";

const GROUND = { notices: "brew", race: "desk", tracking: "write" } as const;
const PICTURE = { notices: "notice", race: "lamp", tracking: "plug" } as const;

function Actions({ name, place }: { name: LabName; place: "lead" | "mid" }) {
  const copy = useCopy();
  const store = useStore();
  const { stage } = useShop().labs[name];
  const id = place === "lead" ? "go" : "go-mid";
  const main: [string, (() => void) | null] =
    stage === "run"
      ? [copy.lab.running, null]
      : stage === "idle"
        ? [copy.lab.go[name], () => void store.runLab(name)]
        : stage === "off"
          ? [copy.lab.back, () => void store.showTrackingBack()]
          : name === "tracking"
            ? [copy.lab.over, () => store.startOver()]
            : [copy.lab.next[name], () => store.see(name === "notices" ? "race" : "tracking")];
  return (
    <>
      <button type="button" className="btn" id={id} aria-disabled={main[1] ? undefined : true} onClick={main[1] ?? undefined}>
        {main[0]}
      </button>
      {stage === "done" ? (
        <button type="button" className="link" onClick={() => void store.runLab(name)}>
          {copy.lab.again[name]}
        </button>
      ) : null}
      <Took name={name} />
    </>
  );
}

function Took({ name }: { name: LabName }) {
  const copy = useCopy();
  const { labs } = useShop();
  const { stage } = labs[name];
  if (stage !== "done" && stage !== "off") return null;
  const text =
    name === "race"
      ? labs.race.run && copy.lab.tookRace(labs.race.run.result.naive.ms, labs.race.run.result.store.ms, labs.race.run.result.pauseMs)
      : labs[name].run && copy.lab.took(labs[name].run.result.ms);
  if (!text) return null;
  return (
    <p className="took">
      {name === "race" ? `${copy.lab.vary} ` : null}
      {text}
    </p>
  );
}

export function Stage() {
  const copy = useCopy();
  const store = useStore();
  const { shop, view, open, labs, problem, windowMs, paper, orders } = useShop();
  const { stage } = labs[view];
  const finished = stage === "done" || stage === "off";
  const [heading, say] = copy.lab.lead[view];
  const title = isNeutral({ labs }, view) ? copy.tour.scenes[view].last : heading;
  const sent = labs.notices.run;
  const paid = lastPaidCents({ paper, orders });
  const price = view === "notices" ? (sent?.result.priceCents ?? paid ?? setPrice(shop)) : setPrice(shop);
  const own = sent ? sent.yourOrder : paid !== null;
  const mid =
    stage === "idle" ? null : (
      <div className="mid">
        <Actions name={view} place="mid" />
      </div>
    );
  return (
    <section className={`top stage ground-${GROUND[view]}${stage === "idle" ? "" : " ran"}`}>
      <div className="switch">
        <div className="tabs" role="group" aria-label={copy.lab.tabsAria}>
          {LAB_ORDER.map((name, index) => (
            <button type="button" key={name} id={`tab-${name}`} aria-pressed={name === view} aria-disabled={index < open ? undefined : true} onClick={index < open ? () => store.see(name) : undefined}>
              {copy.lab.tabs[name]}
            </button>
          ))}
        </div>
        <button type="button" className="link rewatch" onClick={() => store.startTour()}>
          {copy.tour.again}
        </button>
      </div>
      <div className="lead">
        <h2 id="lead" tabIndex={-1}>
          {title}
        </h2>
        <p>{say({ price: copy.usd(price), own, windowMs: labs.race.run?.result.windowMs ?? windowMs })}</p>
        <div className="row">
          <Actions name={view} place="lead" />
        </div>
        <ReplayedNote name={view} />
        {problem?.where === view ? <ProblemNote problem={problem} /> : null}
      </div>
      <div className="bench" id="bench">
        <Slips name={view} />
        {stage === "done" ? null : mid}
        {finished ? (
          <Decision name={view} />
        ) : (
          <div className="pic">
            <Art name={PICTURE[view]} />
          </div>
        )}
        {stage === "done" ? mid : null}
      </div>
    </section>
  );
}
