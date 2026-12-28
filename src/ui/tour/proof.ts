import type { LabName } from "@/contract";
import type { TourStep } from "@/i18n/en";
import type { State } from "../state/types";

export const TOUR_STEPS: TourStep[] = ["buy", "notices", "race", "tracking"];

export const isYours = ({ labs }: Pick<State, "labs">, lab: LabName) => labs[lab].run?.replayed === false;

export function isNeutral({ labs }: Pick<State, "labs">, lab: LabName) {
  const { run } = labs[lab];
  return run !== null && (run.replayed || (lab === "notices" && !labs.notices.run?.yourOrder));
}

export function isProved({ phase, labs }: Pick<State, "phase" | "labs">, step: TourStep) {
  if (step === "buy") return phase === "stage";
  if (labs[step].stage !== "done") return false;
  if (step === "notices") return labs.notices.run?.result.store.sales === 1;
  if (step === "race") return labs.race.run?.result.store.sold === 1;
  const result = labs.tracking.run?.result;
  return result !== undefined && result.storeBack.reportCents === result.tillCents;
}
