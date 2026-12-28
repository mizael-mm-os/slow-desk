import type {
  ApiError,
  ApiErrorCode,
  CreateOrder,
  LabName,
  LabRun,
  NoticesRun,
  OrderView,
  PayOrder,
  RaceResult,
  ReceiptView,
  ShopView,
  TrackingResult,
  Variant,
} from "@/contract";
import { wait } from "./dom";

export type Failure = { ok: false; error: ApiErrorCode | "network"; variants: Variant[]; retryAfter: number | null };
export type Reply<T> = { ok: true; data: T } | Failure;
export type LabRuns = { notices: NoticesRun; race: LabRun<RaceResult>; tracking: LabRun<TrackingResult> };

const DROPPED: Failure = { ok: false, error: "network", variants: [], retryAfter: null };

async function reach(path: string, body: unknown) {
  const once = () =>
    fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  try {
    return await once();
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    await wait(500);
    return once();
  }
}

async function call<T>(path: string, body?: unknown): Promise<Reply<T>> {
  try {
    const response = await reach(path, body);
    const data: unknown = await response.json();
    if (response.ok) return { ok: true, data: data as T };
    const failure = data as ApiError;
    return { ok: false, error: failure.error, variants: failure.variants ?? [], retryAfter: failure.retryAfter ?? null };
  } catch {
    return DROPPED;
  }
}

export const api = {
  shop: () => call<ShopView>("/api/shop"),
  createOrder: (order: CreateOrder) => call<OrderView>("/api/orders", order),
  order: (code: string) => call<OrderView>(`/api/orders/${encodeURIComponent(code)}`),
  pay: (code: string, choice: PayOrder) => call<OrderView>(`/api/orders/${encodeURIComponent(code)}/pay`, choice),
  receipt: (after: number) => call<ReceiptView>(`/api/receipt?after=${after}`),
  lab: <N extends LabName>(name: N) => call<LabRuns[N]>(`/api/lab/${name}`, {}),
};
