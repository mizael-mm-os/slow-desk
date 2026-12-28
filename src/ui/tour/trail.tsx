"use client";

import { useCopy } from "../copy";
import { useShop, useStore } from "../shop/shop-provider";
import { isProved, TOUR_STEPS } from "./proof";

export function Trail() {
  const copy = useCopy();
  const store = useStore();
  const state = useShop();
  const here = state.finale ? null : state.phase === "stage" ? state.view : "buy";
  return (
    <nav className="trail" aria-label={copy.tour.label}>
      <ol>
        {TOUR_STEPS.map((step, index) => {
          const proved = isProved(state, step);
          return (
            <li key={step} className={`${proved ? "proved" : ""}${step === here ? " here" : ""}`} aria-current={step === here ? "step" : undefined}>
              <span className="dot" aria-hidden="true">
                {proved ? (
                  <svg viewBox="0 0 20 20">
                    <path d="M5 10.5l3.5 3.5 6.500-8" />
                  </svg>
                ) : (
                  index + 1
                )}
              </span>
              <span className="stop" aria-hidden="true">
                {copy.tour.steps[step]}
                {proved ? <small>{copy.tour.proofs[step]}</small> : null}
              </span>
              <span className="sr">{proved ? `${copy.tour.steps[step]}, ${copy.tour.done}` : copy.tour.steps[step]}</span>
            </li>
          );
        })}
      </ol>
      <p className="where" aria-hidden="true">
        <b>{here ? copy.tour.steps[here] : TOUR_STEPS.every((step) => isProved(state, step)) ? copy.tour.allDone : copy.tour.someLeft}</b>
        {here ? <span>{copy.tour.position(TOUR_STEPS.indexOf(here) + 1)}</span> : null}
      </p>
      {here ? (
        <button type="button" className="link" id="skip" onClick={() => store.skipTour()}>
          {copy.tour.skip}
        </button>
      ) : null}
    </nav>
  );
}
