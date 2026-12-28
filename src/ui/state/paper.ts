import type { LabName, ReceiptLine } from "@/contract";
import type { Entry, Labs, State, TestStep } from "./types";

export function addLine(paper: Entry[], line: ReceiptLine): { paper: Entry[]; added: string[] } {
  const id = `line-${line.id}`;
  if (paper.some((entry) => entry.id === id)) return { paper, added: [] };
  const entry: Entry = { id, type: "line", code: line.order, line };
  const at = paper.findLastIndex((other) => (other.type === "order" || other.type === "line") && other.code === line.order);
  if (at >= 0) return { paper: paper.toSpliced(at + 1, 0, entry), added: [id] };
  const head: Entry = { id: `order-${line.order}`, type: "order", code: line.order };
  return { paper: [...paper, head, entry], added: [head.id, id] };
}

export const agrees = (paper: Entry[], lines: ReceiptLine[]) =>
  paper.every((entry) => entry.type !== "line" || lines.some((line) => line.id === entry.line.id && line.at === entry.line.at));

export function lastPaidCents({ paper, orders }: Pick<State, "paper" | "orders">) {
  const paid = paper.flatMap((entry) => (entry.type === "line" && entry.line.kind === "money_in" && orders[entry.code]?.status !== "refunded" ? [entry.line] : []));
  const last = paid.sort((one, other) => other.id - one.id)[0];
  return last ? (orders[last.order]?.totalCents ?? null) : null;
}

export const withoutTest = (paper: Entry[], lab: LabName) => paper.filter((entry) => !((entry.type === "test" || entry.type === "step") && entry.lab === lab));
export const withoutOrders = (paper: Entry[]) => paper.filter((entry) => entry.type === "test" || entry.type === "step");
export const withoutTests = (paper: Entry[]) => paper.filter((entry) => entry.type === "order" || entry.type === "line");

const step = (lab: LabName, at: string, name: TestStep, n: number, cents = 0, crossed = false): Entry => ({
  id: `${lab}-${name}-${n}`,
  type: "step",
  lab,
  step: name,
  n,
  at,
  cents,
  crossed,
});

export function noticeStep(labs: Labs, index: number): Entry | null {
  const run = labs.notices.run;
  const notice = run?.result.notices[index];
  if (!run || !notice) return null;
  const recorded = notice.store === "recorded";
  return step("notices", run.at, notice.store, index + 1, recorded ? run.result.priceCents : 0, !recorded);
}

export function raceSteps(labs: Labs): Entry[] {
  const run = labs.race.run;
  if (!run) return [];
  const { store, priceCents } = run.result;
  const refused = store.buyers.filter((buyer) => buyer === "refused").length;
  return [step("race", run.at, "lampHeld", store.sold), step("race", run.at, "refused", refused), step("race", run.at, "lampPaid", store.sold, store.sold * priceCents)];
}

export function trackingSteps(labs: Labs, part: "down" | "back"): Entry[] {
  const run = labs.tracking.run;
  if (!run) return [];
  const { sales, tillCents, storeDown, storeBack } = run.result;
  return part === "down"
    ? [step("tracking", run.at, "down", 0), step("tracking", run.at, "sales", sales, tillCents), step("tracking", run.at, "waiting", storeDown.waiting)]
    : [step("tracking", run.at, "back", 0), step("tracking", run.at, "sent", storeBack.measured), step("tracking", run.at, "report", storeBack.reportCents)];
}
