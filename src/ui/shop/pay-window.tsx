"use client";

import { useState } from "react";
import { useCopy } from "../copy";
import { bagTotal } from "../state/bag";
import type { Way } from "../state/types";
import { useShop, useStore } from "./shop-provider";
import { Window } from "./window";

const WAYS: Way[] = ["card", "transfer", "declined"];

export function PayWindow() {
  const copy = useCopy();
  const store = useStore();
  const { bag, tour } = useShop();
  const [way, setWay] = useState<Way>("card");
  const pay = (measure: boolean) => void store.buy({ way, measure });
  return (
    <Window id="pay" small focus="payh" onClose={() => store.openWindow(null)}>
      <div className="bag">
        <h2 id="payh" tabIndex={-1}>
          {copy.pay.title}
        </h2>
        <p className="meta">{copy.pay.note}</p>
        <fieldset>
          <legend>{copy.pay.legend}</legend>
          <div className="opts">
            {WAYS.map((one) => (
              <label key={one}>
                <input type="radio" name="way" value={one} checked={one === way} onChange={() => setWay(one)} />
                {copy.pay[one]}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="tot">
          <span>{copy.total}</span>
          <span>{copy.usd(bagTotal(bag))}</span>
        </p>
        <section className="measure" aria-labelledby="measureh">
          <h3 id="measureh">{copy.pay.measureTitle}</h3>
          <p>{copy.pay.measureNote}</p>
          {tour ? <p className="hint">{copy.tour.coach.pay}</p> : null}
          <div>
            <button type="button" className="btn" onClick={() => pay(true)}>
              {copy.pay.accept}
            </button>
            <button type="button" className="btn" onClick={() => pay(false)}>
              {copy.pay.refuse}
            </button>
          </div>
        </section>
      </div>
    </Window>
  );
}
