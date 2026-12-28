import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { SHOP_HOURS } from "../modules/shop.ts";
import { config } from "./config.ts";
import { openSeal, sealShop } from "./shop-cookie.ts";

const COOKIE = "slow_desk_shop";

export async function currentShopId() {
  return openSeal((await cookies()).get(COOKIE)?.value);
}

export async function rememberShop(id: string) {
  (await cookies()).set(COOKIE, sealShop(id), {
    httpOnly: true,
    sameSite: "lax",
    secure: config().STORE_MODE !== "local",
    path: "/",
    maxAge: SHOP_HOURS * 3600,
  });
}

export async function giveShopId() {
  const id = randomUUID();
  await rememberShop(id);
  return id;
}
