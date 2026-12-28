import type { z } from "zod";
import { config } from "./config.ts";
import { storeDb } from "./db.ts";
import { limitUse, TEN_MINUTES, visitorOf } from "./limits.ts";
import { noteError } from "./log.ts";
import { asRefusal, Refusal } from "./refusal.ts";

function checkOrigin(request: Request) {
  if (request.headers.get("origin") !== config().STORE_URL) throw new Refusal("forbidden");
}

export async function readBody(request: Request, mostBytes: number) {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of request.body ?? []) {
    size += part.byteLength;
    if (size > mostBytes) throw new Refusal("invalid", {}, 413);
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}

export async function readJson<T>(request: Request, schema: z.ZodType<T>, mostBytes = 4096) {
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") throw new Refusal("invalid", {}, 415);
  const body = await readBody(request, mostBytes);
  try {
    return schema.parse(JSON.parse(body));
  } catch {
    throw new Refusal("invalid");
  }
}

export function reply(body: unknown, status = 200, headers: Record<string, string> = {}) {
  const transport: Record<string, string> = config().STORE_MODE === "public" ? { "strict-transport-security": "max-age=31536000" } : {};
  return Response.json(body, { status, headers: { "cache-control": "no-store", ...transport, ...headers } });
}

async function replyRefusal(name: string, error: unknown) {
  const refusal = asRefusal(error);
  if (refusal !== error) await noteError(storeDb(), name, error);
  const { retryAfter } = refusal.body;
  return reply(refusal.body, refusal.status, retryAfter ? { "retry-after": String(retryAfter) } : {});
}

type Options<C> = {
  name: string;
  most: number | null;
  limitName?: string;
  sameOrigin?: boolean;
  run: (request: Request, context: C) => Promise<Response>;
};

export function guarded<C = unknown>({ name, most, limitName = name, sameOrigin = false, run }: Options<C>) {
  return async (request: Request, context: C) => {
    try {
      if (sameOrigin) checkOrigin(request);
      if (most !== null) await limitUse(storeDb(), visitorOf(request.headers), { name: limitName, most, seconds: TEN_MINUTES });
      return await run(request, context);
    } catch (error) {
      return replyRefusal(name, error);
    }
  };
}
