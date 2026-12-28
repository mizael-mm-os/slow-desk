"use client";

import { createContext, useContext } from "react";
import type { Copy } from "@/i18n/en";

export const CopyContext = createContext<Copy | null>(null);

export function useCopy() {
  const copy = useContext(CopyContext);
  if (!copy) throw new Error("Copy is missing");
  return copy;
}
