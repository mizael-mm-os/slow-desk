"use client";

import type { ReactNode } from "react";
import type { LabName } from "@/contract";
import { useCopy } from "../copy";
import { Awning, Seal } from "../lab/store-head";
import { useShop, useStore } from "../shop/shop-provider";
import { LAB_ORDER } from "../state/store";
import { isProved, isYours } from "./proof";
import { Trail } from "./trail";
import { Verdict } from "./verdict";

const SIDES = ["naive", "store"] as const;

function useNumbers(): Record<LabName, [ReactNode, ReactNode]> {
  const copy = useCopy();
  const { notices, race, tracking } = useShop().labs;
  return {
    notices: [copy.usd(notices.run?.result.naive.cents ?? 0), copy.usd(notices.run?.result.store.cents ?? 0)],
    race: [race.run?.result.naive.sold ?? 0, race.run?.result.store.sold ?? 0],
    tracking: [copy.usd(tracking.run?.result.naive.reportCents ?? 0), copy.usd(tracking.run?.result.storeBack.reportCents ?? 0)],
  };
}

export function Finale() {
  const copy = useCopy();
  const store = useStore();
  const numbers = useNumbers();
  const state = useShop();
  const { contactUrl } = state.shop;
  const again = LAB_ORDER.find((name) => !isYours(state, name));
  const whole = LAB_ORDER.every((name) => state.labs[name].run);
  const { finale } = copy.tour;
  return (
    <section className="top stage tour finale ground-brew">
      <Trail />
      <div>
        <h2 id="lead" tabIndex={-1}>
          {finale.title}
        </h2>
        <p className="say">{again ? (whole ? finale.sayOther : finale.saySome) : finale.say}</p>
      </div>
      <ul className="proofs">
        {LAB_ORDER.map((name) => (
          <li key={name} className="slip good on">
            <h3>{finale.measures[name]}</h3>
            {state.labs[name].run ? (
              <dl>
                {SIDES.map((side, index) => (
                  <div key={side} className={`front ${side}`}>
                    <Awning />
                    <dt>{copy.lab[side]}</dt>
                    <dd>
                      <Seal side={side} />
                      {numbers[name][index]}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {isProved(state, name) ? <Verdict name={name} /> : <p className="pending">{state.labs[name].run ? copy.tour.notProved : finale.pending}</p>}
          </li>
        ))}
      </ul>
      <div className="foothold move">
        {contactUrl ? (
          <a className="btn ringed" id="contact" href={contactUrl} rel="noopener">
            {finale.contact}
          </a>
        ) : null}
        <button type="button" className={contactUrl ? "btn alt" : "btn ringed"} id="free" onClick={() => store.breakIt()}>
          {finale.free}
        </button>
        {again ? (
          <button type="button" className="link" id="redo" onClick={() => store.redo(again)}>
            {finale.redo}
          </button>
        ) : null}
      </div>
    </section>
  );
}
