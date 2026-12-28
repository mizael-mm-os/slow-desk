import type { Database, Query } from "../server/db.ts";
import { log } from "../server/log.ts";

export const MOST_ATTEMPTS = 8;
export const LEASE_SECONDS = 30;

const LONGEST_WAIT_MS = 3_600_000;

type Table = "outbox" | "bank_notice";
export type Claimed<T> = { id: string; key: string; shopId: string; orderId: string; payload: T; attempts: number };

export const claimedColumns = `id, key, shop_id as "shopId", order_id as "orderId", payload, attempts`;

export function retryDelayMs(attempt: number, random = Math.random()) {
  return Math.round(Math.min(LONGEST_WAIT_MS, 1000 * 4 ** (attempt - 1)) * (0.5 + random / 2));
}

export async function claimDue<T>(db: Database, table: Table, most: number) {
  await db.query(
    `update ${table} set status = 'stuck', last_error = coalesce(last_error, 'Stopped during the last attempt.')
     where status = 'waiting' and attempts >= $1 and next_attempt_at <= now()`,
    [MOST_ATTEMPTS],
  );
  const { rows } = await db.query<Claimed<T>>(
    `update ${table} set attempts = attempts + 1, next_attempt_at = now() + make_interval(secs => $2)
     where id in (
       select id from ${table}
       where status = 'waiting' and next_attempt_at <= now() and attempts < $3
       order by next_attempt_at
       limit $1
       for update skip locked
     )
     returning ${claimedColumns}`,
    [most, LEASE_SECONDS, MOST_ATTEMPTS],
  );
  return rows;
}

export async function markSent(tx: Query, table: Table, id: string) {
  const { rowCount } = await tx.query(`update ${table} set status = 'sent', sent_at = now(), last_error = null where id = $1 and status <> 'sent'`, [id]);
  return rowCount === 1;
}

export async function markFailed(db: Query, table: Table, { id, attempts }: Pick<Claimed<unknown>, "id" | "attempts">, error: unknown) {
  const stuck = attempts >= MOST_ATTEMPTS;
  await db.query(
    `update ${table} set status = $3, next_attempt_at = now() + make_interval(secs => $4), last_error = $5
     where id = $1 and attempts = $2 and status = 'waiting'`,
    [id, attempts, stuck ? "stuck" : "waiting", retryDelayMs(attempts) / 1000, String(error instanceof Error ? error.message : error).slice(0, 300)],
  );
  log("warn", "delivery_failed", { queue: table, attempts, stuck });
}

export async function releaseStuck(db: Database) {
  let released = 0;
  for (const table of ["outbox", "bank_notice"] as const) {
    const { rowCount } = await db.query(`update ${table} set status = 'waiting', attempts = 0, next_attempt_at = now() where status = 'stuck'`);
    released += rowCount ?? 0;
  }
  return released;
}
