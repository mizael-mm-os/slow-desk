import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "./config.ts";

const seal = (id: string) => createHmac("sha256", config().SHOP_SECRET).update(`shop:${id}`).digest();

export const sealShop = (id: string) => `${id}.${seal(id).toString("base64url")}`;

export function openSeal(value: string | undefined) {
  const [, id, given] = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.([\w-]{43})$/.exec(value ?? "") ?? [];
  if (!id || !given) return null;
  const received = Buffer.from(given, "base64url");
  const expected = seal(id);
  return received.length === expected.length && timingSafeEqual(received, expected) ? id : null;
}
