import type { ReceiptKind } from "@/contract";
import { useCopy } from "../copy";
import { useShop } from "../shop/shop-provider";
import type { Entry } from "../state/types";

export const signOf = (kind: ReceiptKind) => (kind === "money_in" ? "+" : kind === "refund_out" ? "-" : null);

export function useEntryText() {
  const copy = useCopy();
  const { reservedMinutes } = useShop().shop;
  return (entry: Entry) => {
    if (entry.type === "order") return copy.receipt.order(entry.code);
    if (entry.type === "test") return copy.receipt.tests[entry.lab];
    if (entry.type === "step") return copy.receipt.steps[entry.step](entry.n) + (entry.cents ? ` +${copy.usd(entry.cents)}` : "");
    const { kind, count, amountCents } = entry.line;
    const sign = signOf(kind);
    return copy.receipt.lines[kind](count ?? 0, reservedMinutes) + (sign && amountCents !== null ? ` ${sign}${copy.usd(amountCents)}` : "");
  };
}
