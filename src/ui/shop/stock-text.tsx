"use client";

import { useSyncExternalStore } from "react";
import type { Variant } from "@/contract";
import { useCopy } from "../copy";

const never = () => () => {};

export function StockText({ variants }: { variants: Variant[] }) {
  const copy = useCopy();
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  const left = variants.reduce((sum, variant) => sum + variant.available, 0);
  const until = variants.map((variant) => variant.heldUntil).filter((time) => time !== null).sort()[0];
  if (left || !until) return copy.stock(left);
  return copy.held(inBrowser ? new Date(until).toLocaleTimeString(copy.htmlLang, { hour: "numeric", minute: "2-digit" }) : null);
}
