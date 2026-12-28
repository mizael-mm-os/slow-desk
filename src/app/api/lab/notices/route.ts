import type { NoticesRun } from "@/contract.ts";
import { repeatedNotices } from "@/modules/lab/experiments.ts";
import { runLab } from "@/modules/lab/run.ts";
import { lastPaidUnits } from "@/modules/orders.ts";
import { labDb, storeDb } from "@/server/db.ts";
import { guarded, reply } from "@/server/protection.ts";
import { currentShopId } from "@/server/session.ts";

export const POST = guarded({
  name: "lab-notices",
  limitName: "lab",
  most: 30,
  sameOrigin: true,
  async run() {
    const bought = await lastPaidUnits(storeDb(), await currentShopId());
    const run = await runLab(labDb(), "notices", (db) => repeatedNotices(db, bought));
    const answer: NoticesRun = { ...run, yourOrder: bought !== null && !run.replayed };
    return reply(answer);
  },
});
