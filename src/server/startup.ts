import { warmLab } from "../modules/lab/warm-up.ts";
import { config } from "./config.ts";
import { labDb, storeDb } from "./db.ts";
import { noteError } from "./log.ts";

const QUIET_START_MS = 3000;

try {
  config();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

setTimeout(() => {
  warmLab(labDb()).catch((error: unknown) => noteError(storeDb(), "lab_warm_up", error));
}, QUIET_START_MS).unref();
