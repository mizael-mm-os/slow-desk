import type { ShopView, Variant } from "../contract.ts";
import { HOLD_MINUTES } from "../modules/orders.ts";
import { config } from "./config.ts";
import { currentSuggestions } from "./suggestions.ts";

export async function shopView(variants: Variant[]): Promise<ShopView> {
  return { variants, reservedMinutes: HOLD_MINUTES, contactUrl: config().CONTACT_URL ?? null, ...(await currentSuggestions()) };
}
