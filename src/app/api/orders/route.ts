import { createOrder, orderSchema, viewOrder } from "@/modules/orders.ts";
import { storeDb } from "@/server/db.ts";
import { visitorOf } from "@/server/limits.ts";
import { guarded, readJson, reply } from "@/server/protection.ts";
import { currentShopId, giveShopId, rememberShop } from "@/server/session.ts";

export const POST = guarded({
  name: "orders",
  most: 30,
  sameOrigin: true,
  async run(request) {
    const wanted = await readJson(request, orderSchema);
    const known = (await currentShopId()) ?? (await giveShopId());
    const { shopId, order, repeated } = await createOrder(storeDb(), known, wanted, visitorOf(request.headers));
    if (shopId !== known) await rememberShop(shopId);
    return reply(await viewOrder(storeDb(), order), repeated ? 200 : 201);
  },
});
