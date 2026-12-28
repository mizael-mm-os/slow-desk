import { trackingDown } from "@/modules/lab/experiments.ts";
import { runLab } from "@/modules/lab/run.ts";
import { labDb } from "@/server/db.ts";
import { guarded, reply } from "@/server/protection.ts";

export const POST = guarded({
  name: "lab-tracking",
  limitName: "lab",
  most: 30,
  sameOrigin: true,
  run: async () => reply(await runLab(labDb(), "tracking", trackingDown)),
});
