import { z } from "zod";
import type { PayOrder } from "@/contract.ts";
import { pay } from "@/modules/payments/simulator.ts";
import { storeDb } from "@/server/db.ts";
import { guarded, readJson, reply } from "@/server/protection.ts";
import { currentShopId } from "@/server/session.ts";

const schema: z.ZodType<PayOrder> = z.strictObject({ outcome: z.enum(["approve", "decline", "leave"]) });

export const POST = guarded<RouteContext<"/api/orders/[code]/pay">>({
  name: "pay",
  most: 60,
  sameOrigin: true,
  async run(request, { params }) {
    const { outcome } = await readJson(request, schema);
    return reply(await pay(storeDb(), await currentShopId(), (await params).code, outcome));
  },
});
