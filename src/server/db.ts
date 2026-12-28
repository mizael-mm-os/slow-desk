import pg from "pg";
import { config } from "./config.ts";
import { describeError, log } from "./log.ts";

export type Query = Pick<pg.ClientBase, "query">;
export type Database = pg.Pool;

const shared = globalThis as { slowDeskPools?: Map<string, Database> };

export function openPool(connectionString: string, max: number): Database {
  const pool = new pg.Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
    lock_timeout: 3000,
    idle_in_transaction_session_timeout: 5000,
  });
  pool.on("error", (error) => log("warn", "idle_connection_dropped", describeError(error)));
  return pool;
}

function sharedPool(connectionString: string, max: number) {
  shared.slowDeskPools ??= new Map();
  let pool = shared.slowDeskPools.get(connectionString);
  if (!pool) shared.slowDeskPools.set(connectionString, (pool = openPool(connectionString, max)));
  return pool;
}

export const storeDb = () => sharedPool(config().DATABASE_URL, 8);
export const labDb = () => sharedPool(config().LAB_DATABASE_URL, 8);

export async function transaction<T>(db: Database, run: (tx: Query) => Promise<T>) {
  const connection = await db.connect();
  let broken = false;
  try {
    await connection.query("begin");
    const result = await run(connection);
    await connection.query("commit");
    return result;
  } catch (error) {
    await connection.query("rollback").catch(() => (broken = true));
    throw error;
  } finally {
    connection.release(broken);
  }
}
