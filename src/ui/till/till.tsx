"use client";

import { useEffect, useRef } from "react";
import { Art } from "../art/art";
import { useCopy } from "../copy";
import { isCalm, isWide } from "../dom";
import { ReceiptIcon, UpIcon } from "../icons";
import { useShop, useStore } from "../shop/shop-provider";
import { Paper } from "./paper";
import { useEntryText } from "./entry-text";

function Thumb() {
  const copy = useCopy();
  const store = useStore();
  const { phase, view, labs, tour } = useShop();
  const { stage } = labs[view];
  if (tour || phase !== "stage" || stage === "run") return null;
  const [label, act]: [string, () => void] =
    stage === "idle"
      ? [copy.lab.go[view], () => void store.runLab(view)]
      : stage === "off"
        ? [copy.lab.back, () => void store.showTrackingBack()]
        : [copy.lab.why, () => store.showDecision()];
  return (
    <button type="button" className="btn" onClick={act}>
      {label}
    </button>
  );
}

export function Till() {
  const copy = useCopy();
  const store = useStore();
  const { sheet, paper, fresh, glow } = useShop();
  const roll = useRef<HTMLDivElement>(null);
  const textOf = useEntryText();
  const newest = fresh.at(-1);
  const atEnd = newest !== undefined && paper.at(-1)?.id === newest;

  useEffect(() => {
    const box = roll.current;
    if (!atEnd || !box) return;
    const end = performance.now() + (isCalm() ? 0 : 380);
    let frame = 0;
    const run = () => {
      box.scrollTop = box.scrollHeight;
      if (performance.now() < end) frame = requestAnimationFrame(run);
    };
    run();
    return () => cancelAnimationFrame(frame);
  }, [atEnd, newest]);

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isWide() && !document.querySelector("dialog[open]")) store.toggleSheet(false);
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [store]);

  const restored = useRef(false);
  useEffect(() => {
    const box = roll.current;
    if (restored.current || !box || !paper.length) return;
    restored.current = true;
    if (!fresh.length) box.scrollTop = box.scrollHeight;
  }, [paper, fresh]);

  const last = paper.at(-1);
  return (
    <aside className={`till${sheet ? " open" : ""}${glow ? " lit" : ""}`} id="till" aria-label={copy.receipt.title}>
      <div className="loose">
        <Art name="pen" />
      </div>
      <button type="button" className="pull" id="pull" aria-expanded={sheet} aria-controls="roll" onClick={() => store.toggleSheet(!sheet)}>
        <ReceiptIcon />
        <span className="last">{last ? textOf(last) : copy.receipt.lastEmpty}</span>
        <UpIcon />
      </button>
      <div className="roll" id="roll" ref={roll} tabIndex={0} role="region" aria-label={copy.receipt.title}>
        <div className="slot" />
        <Paper />
      </div>
      <div className="thumb">
        <Thumb />
      </div>
    </aside>
  );
}
