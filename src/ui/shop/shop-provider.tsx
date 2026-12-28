"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ShopView } from "@/contract";
import type { Copy } from "@/i18n/en";
import { CopyContext } from "../copy";
import { createStore, type Store } from "../state/store";

const StoreContext = createContext<Store | null>(null);

export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error("Store is missing");
  return store;
}

export function useShop() {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, store.get, store.initial);
}

export function ShopProvider({ copy, shop, windowMs, tour, children }: { copy: Copy; shop: ShopView; windowMs: number; tour: boolean; children: ReactNode }) {
  const [store] = useState(() => createStore(shop, windowMs, tour, copy));
  useEffect(() => store.start(), [store]);
  return (
    <CopyContext value={copy}>
      <StoreContext value={store}>{children}</StoreContext>
    </CopyContext>
  );
}
