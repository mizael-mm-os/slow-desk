import { existsSync } from "node:fs";
import { needsAttention, readStatus } from "../src/modules/status-report.ts";
import { config } from "../src/server/config.ts";
import { openPool } from "../src/server/db.ts";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const db = openPool(config().DATABASE_URL, 1);
try {
  const report = await readStatus(db);
  const lines = [
    ["Oldest item in the queue", `${report.oldestInQueueSeconds} s`],
    ["Items stuck", report.stuck],
    ["Expired holds not released", report.expiredHoldsNotReleased],
    ["Till difference", `${report.tillDifferenceCents} cents`],
    ["Stock difference", `${report.stockDifferenceUnits} units`],
    ["Active shops", report.activeShops],
    ["Errors in the last hour", report.errorsLastHour],
  ];
  for (const [name, value] of lines) console.log(`${String(name).padEnd(28)}${value}`);
  if (needsAttention(report)) process.exitCode = 1;
} finally {
  await db.end();
}
