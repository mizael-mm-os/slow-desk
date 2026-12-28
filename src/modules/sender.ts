import { setTimeout as sleep } from "node:timers/promises";
import type { Database } from "../server/db.ts";
import { log, noteError } from "../server/log.ts";
import { releaseExpiredHolds } from "./orders.ts";
import { deliverDue, type Destination } from "./outbox.ts";
import { deliverBankNotices } from "./payments/simulator.ts";
import { purgeShops } from "./shop.ts";

const HOUSEKEEPING_MS = 5000;

async function keepHouse(db: Database) {
  const released = await releaseExpiredHolds(db);
  const purged = await purgeShops(db);
  await db.query("delete from rate_limit where expires_at < now()");
  await db.query("delete from error_count where minute < now() - interval '7 days'");
  if (released || purged) log("info", "housekeeping", { released, purged });
}

type Options = { db: Database; destination: Destination; signal: AbortSignal; pauseMs?: number };

export async function runSender({ db, destination, signal, pauseMs = 500 }: Options) {
  let nextHousekeeping = 0;
  while (!signal.aborted) {
    let busy = false;
    try {
      const confirmed = await deliverBankNotices(db);
      busy = (await deliverDue(db, destination)).sent + confirmed > 0;
      if (Date.now() >= nextHousekeeping) {
        await keepHouse(db);
        nextHousekeeping = Date.now() + HOUSEKEEPING_MS;
      }
    } catch (error) {
      await noteError(db, "sender", error);
    }
    if (!busy) await sleep(pauseMs, undefined, { signal }).catch(() => undefined);
  }
}
