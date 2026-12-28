import { learnIn } from "./learn.ts";
import { migrateAll, STORE_DATABASE } from "./migrate.ts";

export async function prepareAll() {
  const applied = await migrateAll();
  await learnIn(STORE_DATABASE);
  return applied;
}

if (import.meta.main) {
  process.loadEnvFile(".env.db");
  const { store, lab } = await prepareAll();
  console.log(`Store: ${store.join(", ") || "up to date"}. Lab: ${lab.join(", ") || "up to date"}. Suggestions ready.`);
}
