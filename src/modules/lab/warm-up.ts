import { setTimeout as sleep } from "node:timers/promises";
import type { LabName } from "../../contract.ts";
import type { Database } from "../../server/db.ts";
import { log } from "../../server/log.ts";
import { asRefusal } from "../../server/refusal.ts";
import { lastUnit, repeatedNotices, trackingDown } from "./experiments.ts";
import { runLab } from "./run.ts";

const ATTEMPTS = 5;

async function missingResults(db: Database) {
  const { rows } = await db.query<{ lab: LabName }>("select lab from lab_counter where last_at is null order by lab");
  return rows.map(({ lab }) => lab);
}

function runOnce(db: Database, lab: LabName) {
  if (lab === "notices") return runLab(db, lab, (own) => repeatedNotices(own));
  return lab === "race" ? runLab(db, lab, lastUnit) : runLab(db, lab, trackingDown);
}

export async function warmLab(db: Database, restMs = 2000) {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const waiting = await missingResults(db);
    if (!waiting.length) return true;
    for (const missing of waiting) {
      await runOnce(db, missing).catch((error: unknown) => {
        if (asRefusal(error).code !== "busy") throw error;
      });
      await sleep(restMs, undefined, { ref: false });
    }
  }
  const missing = await missingResults(db);
  if (missing.length) log("warn", "lab_not_warm", { missing: missing.join(" ") });
  return missing.length === 0;
}
