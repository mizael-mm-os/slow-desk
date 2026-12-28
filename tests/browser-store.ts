import { spawn } from "node:child_process";
import { prepareDatabases, startStore, storeEnvironment } from "./routes/support.ts";

export const BROWSER_PORT = 3213;

export default async function openBrowserStore() {
  const { urls, close } = await prepareDatabases("test_browser");
  const changes = { ...urls, LIMIT_MULTIPLIER: "1000", TRUSTED_PROXY: "none" };
  const store = await startStore(BROWSER_PORT, changes).catch(async (error: unknown) => {
    await close();
    throw error;
  });
  const sender = spawn(process.execPath, ["scripts/sender.ts"], { env: storeEnvironment(BROWSER_PORT, changes), stdio: "ignore" });
  const stopped = new Promise((resolve) => sender.once("exit", resolve));
  return async () => {
    sender.kill();
    await stopped;
    await store.stop();
    await close();
  };
}
