import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import { learnIn } from "../../scripts/learn.ts";
import { appUrl, migrate, ownerUrl } from "../../scripts/migrate.ts";
import type { CreateOrder } from "../../src/contract.ts";

process.loadEnvFile(".env.db");

const next = "node_modules/next/dist/bin/next";
const development = process.env.ROUTES_SERVER === "dev";
const secret = (letter: string) => Buffer.from(`${letter}-routes-0123456789-abcdefghijk`).toString("hex");

export const NOTICE_SECRET = secret("n");

export async function prepareDatabases(name: string) {
  const databases = { store: `${name}_store`, lab: `${name}_lab` };
  const admin = new pg.Client(ownerUrl("postgres"));
  await admin.connect();
  for (const [kind, database] of Object.entries(databases)) {
    await admin.query(`drop database if exists ${database} with (force)`);
    await admin.query(`create database ${database}`);
    await migrate(database, { lab: kind === "lab" });
    if (kind === "store") await learnIn(database);
  }
  const owner = new pg.Pool({ connectionString: ownerUrl(databases.store), max: 2 });
  owner.on("error", () => undefined);
  return {
    owner,
    urls: { DATABASE_URL: appUrl(databases.store), LAB_DATABASE_URL: appUrl(databases.lab) },
    async close() {
      await owner.end();
      for (const database of Object.values(databases)) await admin.query(`drop database if exists ${database} with (force)`);
      await admin.end();
    },
  };
}

export function storeEnvironment(port: number, changes: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const internal = `http://127.0.0.1:${port}`;
  return {
    ...process.env,
    STORE_MODE: "local",
    STORE_URL: internal,
    INTERNAL_URL: internal,
    NOTICE_SECRET,
    LIMIT_SECRET: secret("l"),
    SHOP_SECRET: secret("s"),
    TRUSTED_PROXY: "nginx",
    LIMIT_MULTIPLIER: "1",
    ...changes,
  };
}

export async function startStore(port: number, changes: Record<string, string | undefined>) {
  if (!development && !existsSync(".next/BUILD_ID")) throw new Error("Run npm run build first.");
  const internal = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [next, development ? "dev" : "start", "-H", "127.0.0.1", "-p", String(port)], {
    env: storeEnvironment(port, changes),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (part: Buffer) => (output += part.toString()));
  const ended = new Promise<number | null>((resolve) => child.once("exit", resolve));
  const stop = async () => {
    child.kill();
    await ended;
  };
  for (let tries = 0; tries < 300; tries++) {
    if (child.exitCode !== null) throw new Error(`The store did not start:\n${output}`);
    if (await fetch(`${internal}/api/health`, { headers: { "x-real-ip": "192.0.2.250" } }).then((response) => response.ok, () => false)) return { url: internal, origin: changes.STORE_URL ?? internal, stop, output: () => output };
    await sleep(100);
  }
  await stop();
  throw new Error(`The store took too long to answer:\n${output}`);
}

let lastAddress = 0;

export class Visitor {
  readonly #store: { url: string; origin: string };
  readonly #headers: Record<string, string>;
  cookie = "";

  constructor(store: { url: string; origin: string }, headers: Record<string, string> = { "x-real-ip": `198.51.100.${++lastAddress}` }) {
    this.#store = store;
    this.#headers = headers;
  }

  async send(path: string, { method = "GET", headers = {}, body }: { method?: string; headers?: Record<string, string>; body?: BodyInit } = {}) {
    const response = await fetch(`${this.#store.url}${path}`, {
      method,
      body,
      headers: { ...this.#headers, ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
    });
    const given = response.headers.getSetCookie()[0]?.split(";")[0];
    if (given) this.cookie = given;
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text.startsWith("{") ? JSON.parse(text) : text };
  }

  post(path: string, body: unknown, headers: Record<string, string> = {}) {
    return this.send(path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { origin: this.#store.origin, "content-type": "application/json", ...headers } });
  }
}

export const order = (changes: Partial<CreateOrder> = {}): CreateOrder => ({
  key: randomUUID(),
  items: [{ variant: "pen", quantity: 1, seenPriceCents: 2400 }],
  method: "card",
  measure: true,
  ...changes,
});
