"use client";

import type { ReactNode } from "react";
import type { LabName } from "@/contract";
import type { ProductId } from "../catalog";
import { useCopy } from "../copy";
import { repricedItems, shortItems, variantById } from "../state/bag";
import type { Problem } from "../state/types";
import { useShop, useStore } from "./shop-provider";

const clock = (at: string, lang: string) => new Date(at).toLocaleTimeString(lang, { hour: "numeric", minute: "2-digit" });

export function ReplayedNote({ name }: { name: LabName }) {
  const copy = useCopy();
  const store = useStore();
  const { labs, tour } = useShop();
  const { run, stage } = labs[name];
  if (!run?.replayed) return null;
  return (
    <div className="note last-run" role="status">
      <p>{copy.lab.replayed(clock(run.at, copy.htmlLang))}</p>
      {!tour && (stage === "done" || stage === "off") ? (
        <button type="button" className="link" onClick={() => void store.runLab(name)}>
          {copy.problem.retry}
        </button>
      ) : null}
    </div>
  );
}

export function WaitingNote({ until }: { until: string | null }) {
  const copy = useCopy();
  const time = until ? clock(until, copy.htmlLang) : null;
  return (
    <div className="note" role="status">
      <b>{copy.problem.waitTitle}</b>
      {time ? <p>{copy.problem.wait(time)}</p> : null}
    </div>
  );
}

export function ProblemNote({ problem }: { problem: Problem }) {
  const copy = useCopy();
  const store = useStore();
  const { shop, bag, tour } = useShop();
  const text = copy.problem;
  const nameOf = (id: string) => {
    const variant = variantById(shop, id);
    return variant ? copy.products[variant.product as ProductId].name : id;
  };

  let title = text.otherTitle;
  let body: ReactNode = text.other;
  const acts: [string, () => void][] = [];

  if (problem.kind === "sold_out") {
    title = text.soldOutTitle;
    body = text.soldOut(shortItems(shop, bag).map((item) => nameOf(item.variant)).join(", "));
    acts.push([text.soldOutAct, () => store.updateBag()]);
  } else if (problem.kind === "price_changed") {
    title = text.priceTitle;
    body = repricedItems(shop, bag).map((item) => text.price(nameOf(item.variant), copy.usd(item.seenPriceCents), copy.usd(variantById(shop, item.variant)?.priceCents ?? 0))).join(" ");
    acts.push([text.priceAct, () => store.acceptPrices()]);
  } else if (problem.kind === "failed") {
    const { choice, error, retryAfter, where } = problem;
    const lab = where !== "shop";
    if (error === "busy") title = lab ? text.labBusyTitle : text.busyTitle;
    if (error === "too_many") title = (retryAfter ?? 0) <= 60 ? text.tooManyTitle : lab ? text.labCrowdTitle : text.crowdTitle;
    if (error === "network") title = text.networkTitle;
    if (retryAfter) body = lab ? text.again(retryAfter) : `${text.kept} ${text.again(retryAfter)}`;
    else if (lab) body = text.labNetwork;
    else if (error === "network") body = text.network;
    if (choice) acts.push([text.retry, () => void store.buy(choice)]);
    if (where !== "shop") {
      if (!tour) acts.push([text.retry, () => void store.runLab(where)]);
      if (tour || where !== "tracking") acts.push([text.labNext, () => store.goOn(where)]);
    }
  } else {
    title = text[`${problem.kind}Title`];
    body = text[problem.kind];
    acts.push([text.declinedAct, () => store.checkout()]);
  }

  return (
    <div className="note" role="alert">
      <b>{title}</b>
      <p>{body}</p>
      {acts.length ? (
        <div className="ways-out">
          {acts.map(([label, act]) => (
            <button type="button" className="link" key={label} onClick={act}>
              {label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
