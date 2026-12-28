import { lastUnit } from "@/modules/lab/experiments.ts";
import { runLab } from "@/modules/lab/run.ts";
import { labDb } from "@/server/db.ts";
import { guarded, reply } from "@/server/protection.ts";

export const POST = guarded({
  name: "lab-race",
  limitName: "lab",
  most: 30,
  sameOrigin: true,
  run: async () => reply(await runLab(labDb(), "race", lastUnit)),
});
