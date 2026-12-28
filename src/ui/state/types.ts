import type { BagItem, LabName, OrderView, ReceiptLine, ShopView } from "@/contract";
import type { Failure, LabRuns } from "../api";
import type { ProductId } from "../catalog";

export type Way = "card" | "declined" | "transfer";

export type TestStep =
  | "recorded"
  | "ignored"
  | "lampHeld"
  | "refused"
  | "lampPaid"
  | "down"
  | "sales"
  | "waiting"
  | "back"
  | "sent"
  | "report";

export type Entry =
  | { id: string; type: "order"; code: string }
  | { id: string; type: "line"; code: string; line: ReceiptLine }
  | { id: string; type: "test"; lab: LabName; run: number }
  | { id: string; type: "step"; lab: LabName; step: TestStep; n: number; at: string; cents: number; crossed: boolean };

export type LabStage = "idle" | "run" | "off" | "done";
export type Lab<N extends LabName> = { stage: LabStage; run: LabRuns[N] | null; shown: number; back: number };
export type Labs = { [N in LabName]: Lab<N> };

export type Problem =
  | { where: "shop"; kind: "sold_out" }
  | { where: "shop"; kind: "price_changed" }
  | { where: "shop"; kind: "declined" | "expired" | "refunded" }
  | { where: "shop" | LabName; kind: "failed"; error: Failure["error"]; retryAfter: number | null; choice: Choice | null };

export type Choice = { way: Way; measure: boolean };
export type Window = { kind: "product"; product: ProductId } | { kind: "bag" } | { kind: "pay" } | null;

export type State = {
  shop: ShopView;
  windowMs: number;
  bag: BagItem[];
  phase: "shop" | "stage";
  view: LabName;
  open: number;
  busy: "paying" | "waiting" | null;
  waiting: string | null;
  attempt: { key: string; print: string } | null;
  orders: Record<string, OrderView>;
  paper: Entry[];
  fresh: string[];
  last: number;
  labs: Labs;
  runs: Record<LabName, number>;
  problem: Problem | null;
  sheet: boolean;
  tour: boolean;
  finale: boolean;
  met: boolean;
  you: number;
  ideas: boolean;
  act: number | null;
  clock: number;
  glow: string | null;
  window: Window;
  said: string;
};
