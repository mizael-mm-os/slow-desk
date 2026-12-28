"use client";

import type { LabName } from "@/contract";
import { useCopy } from "../copy";
import { Decision } from "../lab/decision";
import { ProblemNote, ReplayedNote } from "../shop/notes";
import { useShop, useStore } from "../shop/shop-provider";
import { LAB_ORDER } from "../state/store";
import { consequence } from "./after";
import { Coach } from "./coach";
import { Finale } from "./finale";
import { Meeting } from "./meeting";
import { NoticeCaption, NoticeScene } from "./notice-scene";
import { isNeutral, isProved, isYours } from "./proof";
import { RaceCaption, RaceScene } from "./race-scene";
import { TrackingCaption, TrackingScene } from "./tracking-scene";
import { Trail } from "./trail";

const GROUND = { notices: "brew", race: "desk", tracking: "write" } as const;

function Scene({ name }: { name: LabName }) {
  if (name === "notices") return <NoticeScene />;
  return name === "race" ? <RaceScene /> : <TrackingScene />;
}

function Caption({ name, act }: { name: LabName; act: number }) {
  if (name === "notices") return <NoticeCaption index={act} />;
  return name === "race" ? <RaceCaption act={act} /> : <TrackingCaption act={act} />;
}

function Next({ name }: { name: LabName }) {
  const copy = useCopy();
  const store = useStore();
  const state = useShop();
  const proved = isProved(state, name);
  const yours = LAB_ORDER.every((lab) => isYours(state, lab));
  const go = () => {
    if (!proved) void store.runLab(name);
    else if (name === "tracking") store.finish();
    else store.see(name === "notices" ? "race" : "tracking");
  };
  return (
    <div className="move">
      <button type="button" className="btn ringed" id="next" onClick={go}>
        {proved ? (name === "tracking" ? (yours ? copy.tour.finale.go : copy.tour.finale.goOther) : copy.tour.next[name]) : copy.lab.again[name]}
      </button>
      <Coach>{proved ? copy.tour.coach.next[name] : copy.tour.notProved}</Coach>
      <button type="button" className="link" onClick={() => store.watchAgain(name)}>
        {copy.tour.replay}
      </button>
      {isYours(state, name) ? null : (
        <button type="button" className="link" id="retry" onClick={() => void store.runLab(name)}>
          {copy.problem.retry}
        </button>
      )}
    </div>
  );
}

export function TourStage() {
  const copy = useCopy();
  const store = useStore();
  const { labs, act, problem, view, finale, met } = useShop();
  if (finale) return <Finale />;
  if (!met) return <Meeting />;
  const { stage, run } = labs[view];
  const texts = copy.tour.scenes[view];
  return (
    <section className={`top stage tour ground-${GROUND[view]}`}>
      <Trail />
      <h2 id="lead" tabIndex={-1} key={`${view}-${stage === "done"}`}>
        {stage === "done" ? consequence(copy, labs, view) : isNeutral({ labs }, view) ? texts.last : texts.title}
      </h2>
      <ReplayedNote name={view} />
      <Scene name={view} />
      <div className="foothold" aria-live="polite">
        {stage === "idle" ? (
          <div className="move">
            <button type="button" className="btn ringed" id="go" onClick={() => void store.runLab(view)}>
              {problem?.where === view ? copy.problem.retry : texts.go}
            </button>
            {problem?.where === view ? <ProblemNote problem={problem} /> : <Coach>{texts.coach}</Coach>}
          </div>
        ) : null}
        {stage === "run" ? (
          <div className="telling">
            <p className="caption" key={act ?? "asking"}>
              {run && act !== null ? <Caption name={view} act={act} /> : texts.asking}
            </p>
            {run ? (
              <button type="button" className="link" onClick={() => store.skipPlay()}>
                {copy.tour.skipPlay}
              </button>
            ) : null}
          </div>
        ) : null}
        {stage === "done" ? <Next name={view} /> : null}
      </div>
      {stage === "done" ? (
        <>
          <details className="reason" key={view}>
            <summary>{copy.tour.why}</summary>
            <Decision name={view} />
          </details>
        </>
      ) : null}
    </section>
  );
}
