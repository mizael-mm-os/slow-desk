import { createHmac } from "node:crypto";
import { isIP, isIPv6 } from "node:net";
import { config } from "./config.ts";
import type { Query } from "./db.ts";
import { Refusal } from "./refusal.ts";

export const TEN_MINUTES = 600;

const MOST_REMEMBERED = 10_000;

export type Limit = { name: string; most: number; seconds: number };

const refusedUntil = new Map<string, number>();

export function groupAddress(address: string) {
  if (!isIPv6(address)) return address;
  const ipv4 = /^::ffff:([\d.]+)$/i.exec(address)?.[1];
  if (ipv4) return ipv4;
  const [start = [], end = []] = address.split("%")[0]!.split("::").map((side) => side.split(":").filter(Boolean));
  const zeros = Array<string>(Math.max(0, 8 - start.length - end.length)).fill("0");
  return [...start, ...zeros, ...end].slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16)).join(":");
}

export function visitorAddress(headers: Pick<Headers, "get">) {
  if (config().TRUSTED_PROXY === "none") return "direct";
  const address = headers.get("x-real-ip")?.trim() ?? "";
  return isIP(address) ? groupAddress(address) : "direct";
}

export function visitorOf(headers: Pick<Headers, "get">) {
  return createHmac("sha256", config().LIMIT_SECRET).update(visitorAddress(headers)).digest("hex").slice(0, 32);
}

function rememberRefusal(key: string, seconds: number) {
  if (refusedUntil.size >= MOST_REMEMBERED) {
    for (const [known, until] of refusedUntil) if (until <= Date.now()) refusedUntil.delete(known);
    const oldest = refusedUntil.keys().next().value;
    if (refusedUntil.size >= MOST_REMEMBERED && oldest !== undefined) refusedUntil.delete(oldest);
  }
  refusedUntil.set(key, Date.now() + seconds * 1000);
}

function checkMemory(key: string) {
  const until = refusedUntil.get(key);
  if (until === undefined) return;
  const left = Math.ceil((until - Date.now()) / 1000);
  if (left > 0) throw new Refusal("too_many", { retryAfter: left });
  refusedUntil.delete(key);
}

export async function limitUse(db: Query, visitor: string, { name, most, seconds }: Limit) {
  if (seconds > TEN_MINUTES) throw new RangeError("No visitor may wait more than 10 minutes.");
  const key = `${name}:${visitor}`;
  checkMemory(key);
  const { rows } = await db.query<{ total: number; left: number }>(
    `insert into rate_limit (key, window_start, total, expires_at)
     values ($1, date_bin(make_interval(secs => $2), now(), 'epoch'), 1, date_bin(make_interval(secs => $2), now(), 'epoch') + make_interval(secs => $2))
     on conflict (key, window_start) do update set total = rate_limit.total + 1
     returning total, ceil(extract(epoch from expires_at - now()))::integer as left`,
    [key, seconds],
  );
  const { total, left } = rows[0]!;
  if (total <= most * config().LIMIT_MULTIPLIER) return;
  const retryAfter = Math.max(1, left);
  rememberRefusal(key, retryAfter);
  throw new Refusal("too_many", { retryAfter });
}
