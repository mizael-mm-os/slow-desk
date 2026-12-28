import { existsSync } from "node:fs";
import { reportDestination } from "../src/modules/outbox.ts";
import { releaseStuck } from "../src/modules/queue.ts";
import { runSender } from "../src/modules/sender.ts";
import { config } from "../src/server/config.ts";
import { openPool } from "../src/server/db.ts";
import { log } from "../src/server/log.ts";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const db = openPool(config().DATABASE_URL, 4);
const stopping = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => stopping.abort());

if (process.argv.includes("--retry-stuck")) log("info", "stuck_back_in_line", { total: await releaseStuck(db) });
log("info", "sender_running");
await runSender({ db, destination: reportDestination(db), signal: stopping.signal });
await db.end();
log("info", "sender_stopped");
