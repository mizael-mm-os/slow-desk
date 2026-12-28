import { getOrder } from "@/modules/orders.ts";
import { storeDb } from "@/server/db.ts";
import { guarded, reply } from "@/server/protection.ts";
import { currentShopId } from "@/server/session.ts";

export const GET = guarded<RouteContext<"/api/orders/[code]">>({
  name: "order",
  most: 900,
  async run(_, { params }) {
    return reply(await getOrder(storeDb(), await currentShopId(), (await params).code));
  },
});
