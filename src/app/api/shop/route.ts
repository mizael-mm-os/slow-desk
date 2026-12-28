import { initialVariants } from "@/modules/catalog.ts";
import { listVariants } from "@/modules/shop.ts";
import { storeDb } from "@/server/db.ts";
import { guarded, reply } from "@/server/protection.ts";
import { currentShopId, giveShopId } from "@/server/session.ts";
import { shopView } from "@/server/shop-view.ts";

export const GET = guarded({
  name: "shop",
  most: 1200,
  async run() {
    const shopId = await currentShopId();
    if (!shopId) await giveShopId();
    return reply(await shopView(shopId ? await listVariants(storeDb(), shopId) : initialVariants()));
  },
});
