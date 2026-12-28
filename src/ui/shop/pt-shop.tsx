"use client";

import type { ReactNode } from "react";
import type { ShopView } from "@/contract";
import { pt } from "@/i18n/pt";
import { ShopProvider } from "./shop-provider";

export function PortugueseShop({ shop, windowMs, tour, children }: { shop: ShopView; windowMs: number; tour: boolean; children: ReactNode }) {
  return (
    <ShopProvider copy={pt} shop={shop} windowMs={windowMs} tour={tour}>
      {children}
    </ShopProvider>
  );
}
