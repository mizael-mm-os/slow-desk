export type Locale = "en" | "pt";
export type Method = "card" | "transfer";
export type Outcome = "approve" | "decline" | "leave";
export type OrderStatus = "awaiting" | "paid" | "declined" | "expired" | "refunded";

export type Variant = {
  id: string;
  product: string;
  option: string | null;
  priceCents: number;
  available: number;
  heldForYou: number;
  heldUntil: string | null;
};

export type SuggestionReason =
  | { kind: "fits"; rule: string }
  | { kind: "together"; orders: number; of: number }
  | { kind: "popular"; orders: number; of: number };
export type Suggestion = { product: string; reason: SuggestionReason };

export type ShopView = {
  variants: Variant[];
  reservedMinutes: number;
  contactUrl: string | null;
  suggestions: Record<string, Suggestion[]>;
  learnedFrom: { orders: number; generated: true };
};

export type BagItem = { variant: string; quantity: number; seenPriceCents: number };
export type CreateOrder = { key: string; items: BagItem[]; method: Method; measure: boolean };
export type OrderView = {
  code: string;
  status: OrderStatus;
  totalCents: number;
  items: { variant: string; quantity: number; unitCents: number }[];
  heldUntil: string | null;
};
export type PayOrder = { outcome: Outcome };

export type ReceiptKind =
  | "order_created"
  | "items_held"
  | "hold_released"
  | "notice_received"
  | "notice_repeated"
  | "payment_declined"
  | "money_in"
  | "refund_out"
  | "measure_waiting"
  | "measure_sent"
  | "measure_skipped";
export type ReceiptLine = {
  id: number;
  at: string;
  order: string;
  kind: ReceiptKind;
  amountCents: number | null;
  count: number | null;
};
export type ReceiptView = { lines: ReceiptLine[]; last: number };

export type NoticesResult = {
  priceCents: number;
  notices: { number: number; naive: "recorded" | "ignored"; naiveMs: number; store: "recorded" | "ignored"; storeMs: number }[];
  naive: { sales: number; cents: number };
  store: { sales: number; cents: number };
  ms: number;
};
export type BuyerTimes = [arrivedMs: number, answeredMs: number];
export type RaceResult = {
  buyers: number;
  units: number;
  pauseMs: number;
  windowMs: number;
  priceCents: number;
  naive: { sold: number; buyers: ("got" | "paid_for_nothing" | "refused")[]; times: BuyerTimes[]; ms: number };
  store: { sold: number; buyers: ("got" | "refused")[]; times: BuyerTimes[]; ms: number };
};
export type Send = { sale: number; atMs: number; arrived: boolean };
export type TrackingResult = {
  sales: number;
  tillCents: number;
  naive: { measured: number; lost: number; reportCents: number };
  storeDown: { waiting: number; measured: number; reportCents: number };
  storeBack: { waiting: number; measured: number; reportCents: number; attempts: number };
  timeline: { downMs: number; backMs: number; salesMs: number[]; naiveSends: Send[]; storeSends: Send[] };
  ms: number;
};
export type LabName = "notices" | "race" | "tracking";
export type LabRun<T> = { run: number; at: string; replayed: boolean; result: T };
export type NoticesRun = LabRun<NoticesResult> & { yourOrder: boolean };

export type ApiErrorCode =
  | "invalid"
  | "forbidden"
  | "not_found"
  | "sold_out"
  | "price_changed"
  | "too_many"
  | "busy"
  | "unavailable";
export type ApiError = {
  error: ApiErrorCode;
  variants?: Variant[];
  retryAfter?: number;
};
