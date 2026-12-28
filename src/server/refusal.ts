import type { ApiError, ApiErrorCode } from "../contract.ts";

const statusOf: Record<ApiErrorCode, number> = {
  invalid: 400,
  forbidden: 403,
  not_found: 404,
  sold_out: 409,
  price_changed: 409,
  too_many: 429,
  busy: 503,
  unavailable: 503,
};

export class Refusal extends Error {
  readonly body: ApiError;
  readonly status: number;

  constructor(code: ApiErrorCode, details: Omit<ApiError, "error"> = {}, status = statusOf[code]) {
    super(code);
    this.body = { error: code, ...details };
    this.status = status;
  }

  get code() {
    return this.body.error;
  }
}

const passingTrouble = new Set(["55P03", "57014", "40P01", "40001", "53300"]);

export function asRefusal(error: unknown) {
  if (error instanceof Refusal) return error;
  const code = (error as { code?: unknown } | null)?.code;
  const queueTooLong = error instanceof Error && error.message === "timeout exceeded when trying to connect";
  if (queueTooLong || (typeof code === "string" && passingTrouble.has(code))) return new Refusal("busy", { retryAfter: 2 });
  return new Refusal("unavailable", {}, 500);
}
