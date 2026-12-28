import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { prepareAll } from "./db.ts";
import { appUrl, databaseHost, LAB_DATABASE, STORE_DATABASE } from "./migrate.ts";

if (existsSync(".env.db")) process.loadEnvFile(".env.db");
const project = process.env.COMPOSE_PROJECT_NAME || "slow-desk";
const storeUrl = `http://127.0.0.1:${process.env.STORE_PORT || 3210}`;

const secret = () => randomBytes(32).toString("hex");

function generate(file: string, values: Record<string, string>) {
  writeFileSync(file, Object.entries(values).map(([name, value]) => `${name}=${value}\n`).join(""), { mode: 0o600, flag: "wx" });
  console.log(`${file} created with random secrets.`);
}

function stop(reason: string): never {
  console.error(`${reason}
Bring back the missing files. To start over and lose the demo orders, delete .env.local and .env.db and run:
docker rm -f ${project}-db-1
docker volume rm ${project}_data`);
  process.exit(1);
}

const missing = [".env.db", ".env.local"].filter((file) => !existsSync(file));
const volumeExists = spawnSync("docker", ["volume", "inspect", `${project}_data`]).status === 0;
if (missing.length === 1) stop(`${missing[0]} is missing, and a new one would not match the other file.`);
if (missing.length === 2 && volumeExists) stop("The database already exists, but .env.db and .env.local are missing.");

if (missing.length) generate(".env.db", {
  COMPOSE_PROJECT_NAME: project,
  DB_PORT: process.env.DB_PORT || "55460",
  DB_OWNER_PASSWORD: secret(),
  DB_APP_PASSWORD: secret(),
});
process.loadEnvFile(".env.db");

if (missing.length) generate(".env.local", {
  STORE_MODE: "local",
  STORE_URL: storeUrl,
  INTERNAL_URL: storeUrl,
  DATABASE_URL: appUrl(STORE_DATABASE),
  LAB_DATABASE_URL: appUrl(LAB_DATABASE),
  NOTICE_SECRET: secret(),
  LIMIT_SECRET: secret(),
  SHOP_SECRET: secret(),
});

execFileSync("docker", ["compose", "--project-name", project, "--env-file", ".env.db", "up", "-d", "--wait"], { stdio: "inherit" });
await prepareAll();
console.log(`Database ready at ${databaseHost()}.`);
