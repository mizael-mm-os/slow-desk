import { labDb, storeDb } from "@/server/db.ts";
import { guarded, reply } from "@/server/protection.ts";

export const GET = guarded({
  name: "health",
  most: 600,
  async run() {
    await Promise.all([storeDb().query("select 1"), labDb().query("select 1")]);
    return reply({ status: "ok" });
  },
});
