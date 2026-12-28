"use client";

import type { ReactNode } from "react";
import type { ShopView } from "@/contract";
import { en } from "@/i18n/en";
import { ShopProvider } from "./shop-provider";

export function EnglishShop({ shop, windowMs, tour, children }: { shop: ShopView; windowMs: number; tour: boolean; children: ReactNode }) {
  return (
    <ShopProvider copy={en} shop={shop} windowMs={windowMs} tour={tour}>
      {children}
    </ShopProvider>
  );
}
