import { checkSignature, receiveNotice } from "@/modules/payments/receive.ts";
import { storeDb } from "@/server/db.ts";
import { limitUse, visitorOf } from "@/server/limits.ts";
import { guarded, readBody, reply } from "@/server/protection.ts";
import { Refusal } from "@/server/refusal.ts";

const invalidNotices = { name: "invalid-notices", most: 30, seconds: 600 };

async function readSigned(request: Request) {
  try {
    const body = await readBody(request, 64 * 1024);
    const signature = request.headers.get("stripe-signature");
    checkSignature(body, signature);
    return { body, signature };
  } catch (error) {
    await limitUse(storeDb(), visitorOf(request.headers), invalidNotices);
    throw error;
  }
}

export const POST = guarded({
  name: "notices",
  most: null,
  async run(request) {
    const { body, signature } = await readSigned(request);
    const outcome = await receiveNotice(storeDb(), body, signature);
    if (outcome === "unknown_order") throw new Refusal("not_found");
    if (outcome === "payment_reused") throw new Refusal("invalid", {}, 409);
    return reply({ received: true });
  },
});
