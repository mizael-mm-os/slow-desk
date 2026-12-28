import { headers } from "next/headers";
import type { ShopView } from "../contract.ts";
import { initialVariants } from "../modules/catalog.ts";
import { listVariants } from "../modules/shop.ts";
import { storeDb } from "./db.ts";
import { limitUse, visitorOf } from "./limits.ts";
import { noteError } from "./log.ts";
import { Refusal } from "./refusal.ts";
import { currentShopId } from "./session.ts";
import { shopView } from "./shop-view.ts";

export async function shopViewForPage(): Promise<ShopView> {
  return shopView(await variantsForPage());
}

async function variantsForPage() {
  const shopId = await currentShopId();
  if (!shopId) return initialVariants();
  const visitor = visitorOf(await headers());
  try {
    await limitUse(storeDb(), visitor, { name: "page", most: 300, seconds: 600 });
    return await listVariants(storeDb(), shopId);
  } catch (error) {
    if (!(error instanceof Refusal)) await noteError(storeDb(), "page", error);
    return initialVariants();
  }
}
