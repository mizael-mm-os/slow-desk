import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import type { BagItem, BuyerTimes, NoticesResult, RaceResult, Send, TrackingResult } from "../../contract.ts";
import type { Database } from "../../server/db.ts";
import { Refusal } from "../../server/refusal.ts";
import { createOrder, type OrderRow } from "../orders.ts";
import { deliverDue, reportDestination, type Destination } from "../outbox.ts";
import { receiveNotice } from "../payments/receive.ts";
import { buildNotice, signedNotice } from "../payments/simulator.ts";
import { listVariants, openShop } from "../shop.ts";
import type { Units } from "../stock.ts";
import * as naive from "./naive.ts";
import { allSettledOrThrow, stopwatch, timed } from "./run.ts";

const COFFEE_SET: Units[] = ["dripper", "filters", "mug-green"].map((variant) => ({ variant, quantity: 1 }));
const LAMP = "lamp";
const NOTICES = 3;
const BUYERS = 50;
const UNITS = 1;
const PAUSE_MS = 60;
export const WINDOW_MS = 300;
const SALES = 5;

async function openLabShop(db: Database) {
  const id = randomUUID();
  await openShop(db, id);
  return id;
}

async function pricedItems(db: Database, wanted: Units[]): Promise<BagItem[]> {
  const prices = new Map((await listVariants(db, null)).map(({ id, priceCents }) => [id, priceCents]));
  return wanted.map(({ variant, quantity }) => ({ variant, quantity, seenPriceCents: prices.get(variant)! }));
}

async function order(db: Database, shopId: string, items: BagItem[]) {
  return (await createOrder(db, shopId, { key: randomUUID(), items, method: "card", measure: true })).order;
}

const paymentFor = (placed: OrderRow) => signedNotice(buildNotice(placed, true));

async function storeTill(db: Database, shopId: string) {
  const { rows } = await db.query<{ sales: number; cents: number }>("select count(*)::integer as sales, coalesce(sum(amount_cents), 0)::integer as cents from ledger where shop_id = $1", [shopId]);
  return rows[0]!;
}

async function storeReport(db: Database, shopId: string) {
  const { rows } = await db.query<{ waiting: number; attempts: number; measured: number; reportCents: number }>(
    `select
       (select count(*)::integer from outbox where shop_id = $1 and status <> 'sent') as waiting,
       (select coalesce(sum(attempts), 0)::integer from outbox where shop_id = $1) as attempts,
       (select count(*)::integer from report_entry where shop_id = $1) as measured,
       (select coalesce(sum(amount_cents), 0)::integer from report_entry where shop_id = $1) as "reportCents"`,
    [shopId],
  );
  return rows[0]!;
}

export async function repeatedNotices(db: Database, bought: Units[] | null = null): Promise<NoticesResult> {
  const shopId = await openLabShop(db);
  const placed = await order(db, shopId, await pricedItems(db, bought ?? COFFEE_SET));
  const { body, signature } = paymentFor(placed);
  const { value: start, ms } = await timed(async () => {
    const { rows } = await db.query<{ start: string }>("select clock_timestamp()::text as start");
    await allSettledOrThrow<unknown>(Array.from({ length: NOTICES }, () => [naive.recordNotice(db, body, signature), receiveNotice(db, body, signature)]).flat());
    return rows[0]!.start;
  });
  const naiveServed = await naive.servedAt(db, start);
  const storeServed = await noticesServed(db, shopId, start);
  if (naiveServed.length !== NOTICES || storeServed.length !== NOTICES) throw new Error("A notice left no trace in the lab.");
  return {
    priceCents: placed.totalCents,
    notices: storeServed.map(({ kind, ms: storeMs }, index) => ({
      number: index + 1,
      naive: "recorded",
      naiveMs: naiveServed[index]!,
      store: kind === "notice_received" ? "recorded" : "ignored",
      storeMs,
    })),
    naive: await naive.tillTotals(db),
    store: await storeTill(db, shopId),
    ms,
  };
}

async function noticesServed(db: Database, shopId: string, start: string) {
  const { rows } = await db.query<{ kind: "notice_received" | "notice_repeated"; ms: number }>(
    `select kind, round(extract(epoch from at - $2::timestamptz) * 1000)::integer as ms
     from receipt_line where shop_id = $1 and kind in ('notice_received', 'notice_repeated') order by id`,
    [shopId, start],
  );
  return rows;
}

export async function lastUnit(db: Database, signal: AbortSignal): Promise<RaceResult> {
  const shopId = await openLabShop(db);
  const items = await pricedItems(db, [{ variant: LAMP, quantity: 1 }]);
  const priceCents = items[0]!.seenPriceCents;
  await naive.stockShelf(db, LAMP, UNITS);
  const arrivals = Array.from({ length: BUYERS }, () => Math.random() * WINDOW_MS);
  const letIn = async (buy: (buyer: number) => Promise<boolean>) => {
    const now = stopwatch();
    const visits = arrivals.map(async (delay, buyer) => {
      await sleep(delay, undefined, { signal });
      const arrived = now();
      const bought = await buy(buyer);
      return { bought, times: [arrived, now()] satisfies BuyerTimes };
    });
    const value = await allSettledOrThrow(visits);
    const ms = now();
    return { bought: value.map(({ bought }) => bought), times: value.map(({ times }) => times), ms };
  };

  const unprotected = await letIn((buyer) => naive.buy(db, buyer, LAMP, priceCents, PAUSE_MS, signal));
  const winners = await naive.salesInOrder(db);
  const owners = new Set(winners.slice(0, UNITS));

  const protectedSide = await letIn(async () => {
    try {
      const placed = await order(db, shopId, items);
      const { body, signature } = paymentFor(placed);
      return (await receiveNotice(db, body, signature)) === "applied";
    } catch (error) {
      if (error instanceof Refusal && error.code === "sold_out") return false;
      throw error;
    }
  });
  const { rows } = await db.query<{ sold: number }>("select sold from stock where shop_id = $1 and variant_id = $2", [shopId, LAMP]);

  return {
    buyers: BUYERS,
    units: UNITS,
    pauseMs: PAUSE_MS,
    windowMs: WINDOW_MS,
    priceCents,
    naive: {
      sold: winners.length,
      buyers: unprotected.bought.map((bought, buyer) => (!bought ? "refused" : owners.has(buyer) ? "got" : "paid_for_nothing")),
      times: unprotected.times,
      ms: unprotected.ms,
    },
    store: { sold: rows[0]!.sold, buyers: protectedSide.bought.map((bought) => (bought ? "got" : "refused")), times: protectedSide.times, ms: protectedSide.ms },
  };
}

export async function trackingDown(db: Database, signal: AbortSignal): Promise<TrackingResult> {
  const shopId = await openLabShop(db);
  const items = await pricedItems(db, COFFEE_SET);
  const report = reportDestination(db);
  const saleOf = new Map<string, number>();
  const now = stopwatch();
  const salesMs: number[] = [];
  const naiveSends: Send[] = [];
  const storeSends: Send[] = [];
  let up = true;
  const destination: Destination = {
    async send(measurement, limit) {
      const attempt: Send = { sale: saleOf.get(measurement.orderId)!, atMs: now(), arrived: false };
      storeSends.push(attempt);
      if (!up) throw new Error("The destination is down.");
      await report.send(measurement, limit);
      attempt.arrived = true;
    },
  };

  const { value, ms } = await timed(async () => {
    up = false;
    const downMs = now();
    for (let sale = 1; sale <= SALES; sale++) {
      signal.throwIfAborted();
      const placed = await order(db, shopId, items);
      saleOf.set(placed.id, sale);
      const { body, signature } = paymentFor(placed);
      await receiveNotice(db, body, signature);
      salesMs.push(now());
      const atMs = now();
      naiveSends.push({ sale, atMs, arrived: await naive.measureOnce(db, sale, placed.totalCents, () => up) });
    }
    await deliverDue(db, destination);
    const storeDown = await storeReport(db, shopId);
    up = true;
    const backMs = now();
    let storeBack = storeDown;
    while (storeBack.waiting > 0) {
      await sleep(100, undefined, { signal });
      await deliverDue(db, destination);
      storeBack = await storeReport(db, shopId);
    }
    return { storeDown, storeBack, downMs, backMs };
  });

  const { storeDown, storeBack, downMs, backMs } = value;
  const unprotected = await naive.reportTotals(db);
  return {
    sales: SALES,
    tillCents: (await storeTill(db, shopId)).cents,
    naive: { measured: unprotected.measured, lost: SALES - unprotected.measured, reportCents: unprotected.cents },
    storeDown: { waiting: storeDown.waiting, measured: storeDown.measured, reportCents: storeDown.reportCents },
    storeBack,
    timeline: { downMs, backMs, salesMs, naiveSends, storeSends },
    ms,
  };
}
