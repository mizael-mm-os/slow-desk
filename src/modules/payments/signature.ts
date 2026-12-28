import { createHmac, timingSafeEqual } from "node:crypto";

const TOLERANCE_SECONDS = 300;

const nowInSeconds = () => Math.floor(Date.now() / 1000);

function digest(body: string, secret: string, moment: number) {
  return createHmac("sha256", secret).update(`${moment}.${body}`).digest("hex");
}

export function sign(body: string, secret: string, moment = nowInSeconds()) {
  return `t=${moment},v1=${digest(body, secret, moment)}`;
}

export function signatureMatches(body: string, header: string | null, secret: string, now = nowInSeconds()) {
  const parts = (header ?? "").slice(0, 1000).split(",").map((part) => part.trim());
  const moment = Number(parts.find((part) => /^t=\d{1,12}$/.test(part))?.slice(2) ?? Number.NaN);
  if (!(Math.abs(now - moment) <= TOLERANCE_SECONDS)) return false;
  const expected = Buffer.from(digest(body, secret, moment), "hex");
  return parts
    .filter((part) => /^v1=[0-9a-f]{64}$/.test(part))
    .some((part) => timingSafeEqual(Buffer.from(part.slice(3), "hex"), expected));
}
