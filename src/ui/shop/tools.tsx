"use client";

import { useSyncExternalStore } from "react";
import { useCopy } from "../copy";
import { BagIcon, MoonIcon, SunIcon } from "../icons";
import { bagCount } from "../state/bag";
import { useShop, useStore } from "./shop-provider";

type Theme = "light" | "dark";

function watchTheme(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

const currentTheme = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

export function ThemeButton({ initial }: { initial: Theme }) {
  const copy = useCopy();
  const theme = useSyncExternalStore(watchTheme, currentTheme, () => initial);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="tool"
      id="theme"
      aria-label={copy[next]}
      onClick={() => {
        document.documentElement.dataset.theme = next;
        document.cookie = `theme=${next}; path=/; max-age=31536000; samesite=lax`;
      }}
    >
      <SunIcon />
      <MoonIcon />
    </button>
  );
}

export function BagButton() {
  const copy = useCopy();
  const store = useStore();
  const { bag } = useShop();
  const count = bagCount(bag);
  return (
    <button type="button" className="tool" id="bagbtn" aria-haspopup="dialog" aria-label={copy.bagAria(count)} onClick={() => store.openWindow({ kind: "bag" })}>
      <BagIcon />
      <span className="count">{count || null}</span>
    </button>
  );
}
