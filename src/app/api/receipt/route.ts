import { z } from "zod";
import { readReceipt } from "@/modules/receipt.ts";
import { storeDb } from "@/server/db.ts";
import { guarded, reply } from "@/server/protection.ts";
import { Refusal } from "@/server/refusal.ts";
import { currentShopId } from "@/server/session.ts";

const position = z.string().regex(/^\d{1,9}$/).transform(Number);

export const GET = guarded({
  name: "receipt",
  most: 1800,
  async run(request) {
    const after = position.safeParse(new URL(request.url).searchParams.get("after") ?? "0");
    if (!after.success) throw new Refusal("invalid");
    return reply(await readReceipt(storeDb(), await currentShopId(), after.data));
  },
});
