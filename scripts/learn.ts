import pg from "pg";
import { learn } from "../src/modules/suggestions/summary.ts";
import { ownerUrl, STORE_DATABASE } from "./migrate.ts";

export async function learnIn(database: string) {
  const owner = new pg.Pool({ connectionString: ownerUrl(database), max: 1, statement_timeout: 20_000, lock_timeout: 10_000 });
  try {
    return await learn(owner);
  } finally {
    await owner.end();
  }
}

if (import.meta.main) {
  process.loadEnvFile(".env.db");
  const { orders, together } = await learnIn(STORE_DATABASE);
  console.log(`Learned from ${orders} generated orders: ${together} suggestions came from pairs.`);
}
