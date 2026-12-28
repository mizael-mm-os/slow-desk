import type { LabName } from "@/contract";
import type { Copy } from "@/i18n/en";
import type { Labs } from "../state/types";

export function consequence(copy: Copy, labs: Labs, name: LabName) {
  const { tour } = copy;
  if (name === "notices" && labs.notices.run) {
    const { naive, store } = labs.notices.run.result;
    if (naive.cents > store.cents) return tour.notices.after(copy.usd(naive.cents - store.cents));
  }
  if (name === "race" && labs.race.run) {
    const { naive, units } = labs.race.run.result;
    return naive.sold > units ? tour.race.after(naive.sold - units) : tour.race.lucky;
  }
  if (name === "tracking" && labs.tracking.run) {
    const { naive, tillCents } = labs.tracking.run.result;
    if (naive.reportCents === 0) return tour.tracking.after;
    if (naive.reportCents < tillCents) return tour.tracking.afterSome(copy.usd(tillCents - naive.reportCents));
  }
  return tour.scenes[name].title;
}
