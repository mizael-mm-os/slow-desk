import type { OrderView } from "../contract.ts";
import { transaction, type Database, type Query } from "../server/db.ts";
import { noteError } from "../server/log.ts";
import type { OrderRow } from "./orders.ts";
import { claimDue, markFailed, markSent, type Claimed } from "./queue.ts";
import { print } from "./receipt.ts";

const SEND_TIMEOUT_MS = 3000;

export type Purchase = { order: string; currency: "USD"; valueCents: number; items: OrderView["items"] };
export type Measurement = Pick<Claimed<Purchase>, "key" | "shopId" | "orderId" | "payload">;
export interface Destination {
  send(measurement: Measurement, signal: AbortSignal): Promise<void>;
}

export async function enqueuePurchase(tx: Query, order: OrderRow, items: OrderView["items"]) {
  const payload: Purchase = { order: order.code, currency: "USD", valueCents: order.totalCents, items };
  await tx.query("insert into outbox (shop_id, order_id, key, payload) values ($1, $2, $3, $4)", [order.shopId, order.id, `${order.id}:purchase`, payload]);
}

export function reportDestination(db: Database): Destination {
  return {
    async send({ key, shopId, orderId, payload }) {
      await db.query("insert into report_entry (key, shop_id, order_id, amount_cents) values ($1, $2, $3, $4) on conflict (key) do nothing", [key, shopId, orderId, payload.valueCents]);
    },
  };
}

async function sendInTime(destination: Destination, measurement: Measurement) {
  const signal = AbortSignal.timeout(SEND_TIMEOUT_MS);
  const tooLate = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new Error("The destination took too long.")), { once: true }));
  await Promise.race([destination.send(measurement, signal), tooLate]);
}

function recordSent(db: Database, { id, shopId, orderId }: Claimed<Purchase>) {
  return transaction(db, async (tx) => {
    const { rowCount: shopStands } = await tx.query("select 1 from shop where id = $1 for key share", [shopId]);
    if (shopStands && (await markSent(tx, "outbox", id))) await print(tx, shopId, orderId, [{ kind: "measure_sent" }]);
  });
}

export async function deliverDue(db: Database, destination: Destination, most = 10) {
  const claimed = await claimDue<Purchase>(db, "outbox", most);
  let sent = 0;
  const results = await Promise.allSettled(
    claimed.map(async (measurement) => {
      try {
        await sendInTime(destination, measurement);
      } catch (error) {
        return markFailed(db, "outbox", measurement, error);
      }
      await recordSent(db, measurement);
      sent++;
    }),
  );
  for (const result of results) if (result.status === "rejected") await noteError(db, "delivery_not_recorded", result.reason);
  return { claimed: claimed.length, sent };
}
