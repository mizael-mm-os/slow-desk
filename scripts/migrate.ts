import { readdir, readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";

export const STORE_DATABASE = "slow_desk";
export const LAB_DATABASE = "slow_desk_lab";

const root = new URL("../db/", import.meta.url);

export const databaseHost = () => `127.0.0.1:${process.env.DB_PORT || 55460}`;
export const ownerUrl = (database: string) => `postgres://store_owner:${process.env.DB_OWNER_PASSWORD}@${databaseHost()}/${database}`;
export const appUrl = (database: string) => `postgres://app:${process.env.DB_APP_PASSWORD}@${databaseHost()}/${database}`;

async function prepareRole(client: pg.Client) {
  const { rowCount } = await client.query("select 1 from pg_roles where rolname = 'app'");
  if (!rowCount) await client.query("create role app login");
  const { rows } = await client.query<{ command: string }>("select format('alter role app password %L', $1::text) as command", [process.env.DB_APP_PASSWORD]);
  await client.query(rows[0]!.command);
}

async function prepareRoleAlone(client: pg.Client) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prepareRole(client);
    } catch (error) {
      const anotherWasFaster = /tuple concurrently updated|already exists|pg_authid_rolname_index/.test(String(error));
      if (!anotherWasFaster || attempt === 10) throw error;
      await sleep(50 * attempt);
    }
  }
}

async function pendingFiles(folder: string) {
  return (await readdir(new URL(folder, root))).filter((name) => name.endsWith(".sql")).sort().map((name) => `${folder}${name}`);
}

export async function createDatabase(name: string) {
  const client = new pg.Client(ownerUrl("postgres"));
  await client.connect();
  try {
    const { rowCount } = await client.query("select 1 from pg_database where datname = $1", [name]);
    if (!rowCount) await client.query(`create database ${pg.escapeIdentifier(name)}`);
  } finally {
    await client.end();
  }
}

export async function migrate(database: string, { lab = false } = {}) {
  const client = new pg.Client(ownerUrl(database));
  await client.connect();
  const applied: string[] = [];
  try {
    await prepareRoleAlone(client);
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(3210)");
    await client.query("create table if not exists migration (file text primary key, applied_at timestamptz not null default now())");
    for (const file of [...(await pendingFiles("./")), ...(lab ? await pendingFiles("./lab/") : [])]) {
      const { rowCount } = await client.query("insert into migration (file) values ($1) on conflict do nothing", [file]);
      if (!rowCount) continue;
      await client.query(await readFile(new URL(file, root), "utf8"));
      applied.push(file);
    }
    await client.query("commit");
  } finally {
    await client.end();
  }
  return applied;
}

export async function migrateAll() {
  await createDatabase(LAB_DATABASE);
  return { store: await migrate(STORE_DATABASE), lab: await migrate(LAB_DATABASE, { lab: true }) };
}
