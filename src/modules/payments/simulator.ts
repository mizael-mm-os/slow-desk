import { randomUUID } from "node:crypto";
import type { Outcome, OrderView } from "../../contract.ts";
import { config } from "../../server/config.ts";
import type { Database } from "../../server/db.ts";
import { findOrder, getOrder, viewOrder, type OrderRow } from "../orders.ts";
import { claimDue, claimedColumns, LEASE_SECONDS, markFailed, markSent, type Claimed } from "../queue.ts";
import { canPay } from "../status.ts";
import type { NoticeType } from "./notice.ts";
import { sign } from "./signature.ts";

const TRANSFER_DELAY_SECONDS = 3;
const SEND_TIMEOUT_MS = 8000;

type Charge = Pick<OrderRow, "id" | "method" | "totalCents">;

export function buildNotice({ id, method, totalCents }: Charge, approved: boolean) {
  const paymentId = `pi_sim_${id}`;
  const common = { currency: "usd", metadata: { order_id: id } };
  const session = { ...common, id: `cs_sim_${id}`, object: "checkout.session", amount_total: totalCents, payment_intent: paymentId, payment_status: approved ? "paid" : "unpaid" };
  const intent = { ...common, id: paymentId, object: "payment_intent", amount: totalCents };
  const type: NoticeType =
    method === "transfer"
      ? approved ? "checkout.session.async_payment_succeeded" : "checkout.session.async_payment_failed"
      : approved ? "checkout.session.completed" : "payment_intent.payment_failed";
  return {
    id: approved ? `evt_sim_${id}_paid` : `evt_sim_${randomUUID()}`,
    object: "event",
    type,
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    data: { object: type === "payment_intent.payment_failed" ? intent : session },
  };
}

type Event = ReturnType<typeof buildNotice>;

export function signedNotice(event: Event) {
  const body = JSON.stringify(event);
  return { body, signature: sign(body, config().NOTICE_SECRET) };
}

async function post(event: Event) {
  const { body, signature } = signedNotice(event);
  const response = await fetch(`${config().INTERNAL_URL}/api/payments/notices`, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": signature },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`The store answered ${response.status}.`);
}

async function deliver(db: Database, notice: Claimed<Event>) {
  try {
    await post(notice.payload);
  } catch (error) {
    await markFailed(db, "bank_notice", notice, error);
    return false;
  }
  await markSent(db, "bank_notice", notice.id);
  return true;
}

export async function deliverBankNotices(db: Database, most = 10) {
  const claimed = await claimDue<Event>(db, "bank_notice", most);
  const delivered = await Promise.all(claimed.map((notice) => deliver(db, notice)));
  return delivered.filter(Boolean).length;
}

async function enqueue(db: Database, order: OrderRow, event: Event) {
  const now = order.method === "card";
  const { rows } = await db.query<Claimed<Event>>(
    `insert into bank_notice (shop_id, order_id, key, payload, attempts, next_attempt_at)
     values ($1, $2, $3, $4, $5, now() + make_interval(secs => $6))
     on conflict (key) do update set
       status = 'waiting',
       attempts = case when bank_notice.status = 'stuck' then excluded.attempts else bank_notice.attempts + 1 end,
       next_attempt_at = excluded.next_attempt_at
       where bank_notice.status = 'stuck' or ($5 = 1 and bank_notice.status = 'waiting')
     returning ${claimedColumns}`,
    [order.shopId, order.id, event.id, event, now ? 1 : 0, now ? LEASE_SECONDS : TRANSFER_DELAY_SECONDS],
  );
  return now ? rows[0] : undefined;
}

export async function pay(db: Database, shopId: string | null, code: string, outcome: Outcome): Promise<OrderView> {
  const order = await findOrder(db, shopId, code);
  if (outcome === "leave" || !canPay(order.status)) return viewOrder(db, order);
  const urgent = await enqueue(db, order, buildNotice(order, outcome === "approve"));
  if (urgent) await deliver(db, urgent);
  return getOrder(db, shopId, code);
}
