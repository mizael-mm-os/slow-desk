import { z } from "zod";

const identifier = z.string().min(1).max(200);
const common = { currency: z.string().length(3), metadata: z.object({ order_id: z.uuid() }) };
const cents = z.int().min(1).max(2_000_000_000);

const sessionTypes = ["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed"] as const;
const handledTypes = [...sessionTypes, "payment_intent.payment_failed"] as const;

const envelope = z.object({ id: identifier, type: identifier, livemode: z.literal(false) });

const handled = z.discriminatedUnion("type", [
  z.object({
    type: z.enum(sessionTypes),
    data: z.object({ object: z.object({ ...common, payment_status: z.enum(["paid", "unpaid"]), payment_intent: identifier, amount_total: cents }) }),
  }),
  z.object({
    type: z.literal("payment_intent.payment_failed"),
    data: z.object({ object: z.object({ ...common, id: identifier, amount: cents }) }),
  }),
]);

export type NoticeType = (typeof handledTypes)[number];
export type OrderNotice = { id: string; type: NoticeType; orderId: string; paymentId: string; amountCents: number; currency: string; paid: boolean };

export function readNotice(body: string): OrderNotice | null {
  const json: unknown = JSON.parse(body);
  const { id, type } = envelope.parse(json);
  if (!handledTypes.some((known) => known === type)) return null;
  const event = handled.parse(json);
  const { currency, metadata } = event.data.object;
  const base = { id, type: event.type, orderId: metadata.order_id, currency };
  if (event.type === "payment_intent.payment_failed") {
    return { ...base, paymentId: event.data.object.id, amountCents: event.data.object.amount, paid: false };
  }
  const { payment_intent, amount_total, payment_status } = event.data.object;
  return { ...base, paymentId: payment_intent, amountCents: amount_total, paid: payment_status === "paid" };
}

export function statusFrom({ type, paid }: Pick<OrderNotice, "type" | "paid">) {
  if (type === "payment_intent.payment_failed" || type === "checkout.session.async_payment_failed") return "declined";
  return paid ? "paid" : null;
}
