import { setTimeout as sleep } from "node:timers/promises";
import { config } from "../../server/config.ts";
import type { Database } from "../../server/db.ts";
import { readNotice } from "../payments/notice.ts";
import { signatureMatches } from "../payments/signature.ts";

export async function stockShelf(db: Database, variant: string, units: number) {
  await db.query("insert into naive_stock (variant_id, available) values ($1, $2)", [variant, units]);
}

export async function buy(db: Database, buyer: number, variant: string, amountCents: number, pauseMs: number, signal: AbortSignal) {
  const { rows } = await db.query<{ available: number }>("select available from naive_stock where variant_id = $1", [variant]);
  const seen = rows[0]!.available;
  if (seen < 1) return false;
  await sleep(pauseMs, undefined, { signal });
  await db.query("update naive_stock set available = $2 where variant_id = $1", [variant, seen - 1]);
  await db.query("insert into naive_sale (buyer, amount_cents) values ($1, $2)", [buyer, amountCents]);
  return true;
}

export async function salesInOrder(db: Database) {
  const { rows } = await db.query<{ buyer: number }>("select buyer from naive_sale order by id");
  return rows.map(({ buyer }) => buyer);
}

export async function recordNotice(db: Database, body: string, signature: string) {
  if (!signatureMatches(body, signature, config().NOTICE_SECRET)) throw new Error("The lab signed a notice badly.");
  const notice = readNotice(body);
  if (!notice?.paid) return;
  await db.query("insert into naive_ledger (notice_id, amount_cents) values ($1, $2)", [notice.id, notice.amountCents]);
}

export async function servedAt(db: Database, start: string) {
  const { rows } = await db.query<{ ms: number }>("select round(extract(epoch from at - $1::timestamptz) * 1000)::integer as ms from naive_ledger order by at, id", [start]);
  return rows.map(({ ms }) => ms);
}

export async function tillTotals(db: Database) {
  const { rows } = await db.query<{ sales: number; cents: number }>("select count(*)::integer as sales, coalesce(sum(amount_cents), 0)::integer as cents from naive_ledger");
  return rows[0]!;
}

export async function measureOnce(db: Database, sale: number, amountCents: number, destinationIsUp: () => boolean) {
  try {
    if (!destinationIsUp()) throw new Error("The destination is down.");
    await db.query("insert into naive_report (sale, amount_cents) values ($1, $2)", [sale, amountCents]);
    return true;
  } catch {
    return false;
  }
}

export async function reportTotals(db: Database) {
  const { rows } = await db.query<{ measured: number; cents: number }>("select count(*)::integer as measured, coalesce(sum(amount_cents), 0)::integer as cents from naive_report");
  return rows[0]!;
}
