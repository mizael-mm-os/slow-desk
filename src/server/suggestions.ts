import { nothingLearned, readSummary, type Learned } from "../modules/suggestions/summary.ts";
import { storeDb, type Query } from "./db.ts";
import { noteError } from "./log.ts";

const FRESH_MS = 60_000;
const RETRY_MS = 10_000;
const PATIENCE_MS = 500;

export function suggestionShelf(db: () => Query, now = Date.now) {
  let known = nothingLearned();
  let readAgainAt = 0;
  let reading: Promise<void> | null = null;

  const refresh = async () => {
    try {
      known = await readSummary(db());
      readAgainAt = now() + FRESH_MS;
    } catch (error) {
      readAgainAt = now() + RETRY_MS;
      await noteError(db(), "suggestions", error);
    } finally {
      reading = null;
    }
  };

  return async (): Promise<Learned> => {
    if (now() >= readAgainAt) {
      reading ??= refresh();
      let timer: NodeJS.Timeout | undefined;
      const patience = new Promise<void>((resolve) => (timer = setTimeout(resolve, PATIENCE_MS)));
      await Promise.race([reading, patience]);
      clearTimeout(timer);
    }
    return known;
  };
}

export const currentSuggestions = suggestionShelf(storeDb);
