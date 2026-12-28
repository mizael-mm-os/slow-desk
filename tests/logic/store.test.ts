import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { OrderStatus } from "../../src/contract.ts";
import { priceMoved, totalOf } from "../../src/modules/money.ts";
import { newCode, orderSchema } from "../../src/modules/orders.ts";
import { readNotice, statusFrom } from "../../src/modules/payments/notice.ts";
import { sign, signatureMatches } from "../../src/modules/payments/signature.ts";
import { buildNotice } from "../../src/modules/payments/simulator.ts";
import { retryDelayMs } from "../../src/modules/queue.ts";
import { canMove } from "../../src/modules/status.ts";
import { inLockOrder } from "../../src/modules/stock.ts";
import { parseConfig } from "../../src/server/config.ts";
import type { Query } from "../../src/server/db.ts";
import { groupAddress, limitUse, visitorAddress, visitorOf } from "../../src/server/limits.ts";
import { describeError } from "../../src/server/log.ts";
import { asRefusal, Refusal } from "../../src/server/refusal.ts";
import { openSeal, sealShop } from "../../src/server/shop-cookie.ts";

const environment = {
  STORE_MODE: "local",
  STORE_URL: "http://127.0.0.1:3210",
  INTERNAL_URL: "http://127.0.0.1:3210",
  DATABASE_URL: "postgres://app:fake@127.0.0.1:1/store",
  LAB_DATABASE_URL: "postgres://app:fake@127.0.0.1:1/lab",
  NOTICE_SECRET: "n".repeat(32),
  LIMIT_SECRET: "l".repeat(32),
  SHOP_SECRET: "s".repeat(32),
  TRUSTED_PROXY: "nginx",
};
Object.assign(process.env, environment);

const secret = environment.NOTICE_SECRET;
const orderId = "3f2b8c1e-5d4a-4b6f-9a7e-1c2d3e4f5a6b";
const notice = (charge: Parameters<typeof buildNotice>[0], approved: boolean) => JSON.stringify(buildNotice(charge, approved));
const charge = { id: orderId, method: "card", totalCents: 5900 } as const;

test("a signature only fits its own body, secret and time", () => {
  const header = sign("body", secret, 1000);
  assert.ok(signatureMatches("body", header, secret, 1000));
  assert.ok(signatureMatches("body", header, secret, 1300));
  assert.ok(signatureMatches("body", `${header},v1=${"0".repeat(64)}`, secret, 1000));
  assert.ok(!signatureMatches("body", header, secret, 1301));
  assert.ok(!signatureMatches("body", header, secret, 699));
  assert.ok(!signatureMatches("body.", header, secret, 1000));
  assert.ok(!signatureMatches("body", header, "x".repeat(32), 1000));
  for (const bad of [null, "", "t=1000", "v1=zz", "t=1000,v1=abc", `v1=${"0".repeat(64)}`]) assert.ok(!signatureMatches("body", bad, secret, 1000), String(bad));
});

test("a signature made by the public Stripe recipe is accepted", async () => {
  const key = await crypto.subtle.importKey("raw", Buffer.from(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = Buffer.from(await crypto.subtle.sign("HMAC", key, Buffer.from('1000.{"a":1}'))).toString("hex");
  assert.ok(signatureMatches('{"a":1}', `t=1000,v1=${digest}`, secret, 1000));
});

test("notices are read by shape, and test mode is required", () => {
  const paid = readNotice(notice(charge, true))!;
  assert.deepEqual({ order: paid.orderId, cents: paid.amountCents, currency: paid.currency, paid: paid.paid }, { order: orderId, cents: 5900, currency: "usd", paid: true });
  assert.equal(statusFrom(paid), "paid");
  assert.equal(statusFrom(readNotice(notice(charge, false))!), "declined");
  assert.equal(statusFrom(readNotice(notice({ ...charge, method: "transfer" }, true))!), "paid");
  assert.equal(statusFrom(readNotice(notice({ ...charge, method: "transfer" }, false))!), "declined");
  assert.equal(statusFrom({ type: "checkout.session.completed", paid: false }), null);
  assert.equal(readNotice(JSON.stringify({ id: "evt_1", type: "customer.created", livemode: false })), null);
  assert.throws(() => readNotice(notice(charge, true).replace('"livemode":false', '"livemode":true')));
  assert.throws(() => readNotice(notice(charge, true).replace("5900", "59.5")));
  assert.throws(() => readNotice(notice(charge, true).replace(`"order_id":"${orderId}"`, `"order_id":"1"`)));
});

test("the approval of one order is always the same notice", () => {
  const id = (approved: boolean) => readNotice(notice(charge, approved))!.id;
  assert.equal(id(true), id(true));
  assert.notEqual(id(false), id(false));
});

test("orders only move along the allowed paths", () => {
  const statuses: OrderStatus[] = ["awaiting", "paid", "declined", "expired", "refunded"];
  const allowed = statuses.flatMap((from) => statuses.filter((to) => canMove(from, to)).map((to) => `${from}>${to}`));
  assert.deepEqual(allowed, [
    "awaiting>paid", "awaiting>declined", "awaiting>expired",
    "paid>refunded",
    "declined>paid", "declined>declined", "declined>expired",
    "expired>paid", "expired>refunded",
  ]);
});

test("money is whole cents and positive", () => {
  assert.equal(totalOf([{ quantity: 1, unitCents: 3200 }, { quantity: 2, unitCents: 900 }]), 5000);
  for (const bad of [{ quantity: 0, unitCents: 1 }, { quantity: 1.5, unitCents: 1 }, { quantity: 1, unitCents: 0.1 }, { quantity: -1, unitCents: 100 }]) assert.throws(() => totalOf([bad]), RangeError);
  assert.throws(() => totalOf([]), RangeError);
});

test("a price that moved up, down or vanished is noticed", () => {
  const seen = [{ variant: "pen", seenPriceCents: 2400 }];
  assert.ok(!priceMoved(seen, new Map([["pen", 2400]])));
  assert.ok(priceMoved(seen, new Map([["pen", 2300]])));
  assert.ok(priceMoved(seen, new Map([["pen", 2500]])));
  assert.ok(priceMoved(seen, new Map()));
});

test("the order body is strict", () => {
  const good = { key: crypto.randomUUID(), items: [{ variant: "pen", quantity: 1, seenPriceCents: 2400 }], method: "card", measure: true };
  const accepts = (body: unknown) => orderSchema.safeParse(body).success;
  assert.ok(accepts(good));
  assert.ok(!accepts({ ...good, totalCents: 1 }));
  assert.ok(!accepts({ ...good, key: "1" }));
  assert.ok(!accepts({ ...good, items: [] }));
  assert.ok(!accepts({ ...good, items: [...good.items, ...good.items] }));
  assert.ok(!accepts({ ...good, items: [{ ...good.items[0], quantity: 100 }] }));
  assert.ok(!accepts({ ...good, items: [{ ...good.items[0], quantity: -1 }] }));
  assert.ok(!accepts({ ...good, method: "cash" }));
});

test("the shop cookie only opens with its own seal", () => {
  const id = crypto.randomUUID();
  const sealed = sealShop(id);
  assert.equal(openSeal(sealed), id);
  const other = crypto.randomUUID();
  for (const bad of [undefined, "", id, `${id}.`, `${other}${sealed.slice(36)}`, `${sealed.slice(0, -2)}xx`, `${sealed}A`, sealed.toUpperCase()]) assert.equal(openSeal(bad), null, String(bad));
});

test("only the address written by nginx counts, and never X-Forwarded-For", () => {
  const headers = (values: Record<string, string>) => new Headers(values);
  assert.equal(visitorAddress(headers({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1" })), "203.0.113.7");
  assert.equal(visitorAddress(headers({ "x-forwarded-for": "198.51.100.1" })), "direct");
  assert.equal(visitorAddress(headers({ "x-real-ip": "not an address" })), "direct");
  assert.doesNotMatch(visitorOf(headers({ "x-real-ip": "203.0.113.7" })), /203/);
});

test("whoever was already refused does not write to the database again", async () => {
  let writes = 0;
  const db = { query: async () => ({ rows: [{ total: ++writes, left: 60 }] }) } as unknown as Query;
  const use = () => limitUse(db, "visitor", { name: "test", most: 2, seconds: 60 });
  await use();
  await use();
  for (let attempt = 0; attempt < 20; attempt++) await assert.rejects(use(), { code: "too_many" });
  assert.equal(writes, 3);
  await assert.rejects(limitUse(db, "visitor", { name: "slow", most: 1, seconds: 601 }), RangeError);
  await limitUse(db, "another", { name: "test", most: 100, seconds: 60 });
  assert.equal(writes, 4);
});

test("log lines carry no database values", () => {
  const error = Object.assign(new Error('duplicate key (key)=(3f2b8c1e)'), { severity: "ERROR", code: "23505", detail: "Key (key)=(3f2b8c1e)", constraint: "orders_key", table: "orders" });
  assert.doesNotMatch(JSON.stringify(describeError(error)), /3f2b8c1e/);
  assert.doesNotMatch(JSON.stringify(describeError(new Error("first\nsecond"))), /\\n/);
});

test("locks always follow the same order", () => {
  const variants = (names: string[]) => inLockOrder(names.map((variant) => ({ variant }))).map(({ variant }) => variant);
  assert.deepEqual(variants(["pen", "lamp", "mug-sand", "mug-coal"]), variants(["mug-coal", "mug-sand", "lamp", "pen"]));
});

test("attempts are spaced further apart, up to one hour", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((attempt) => retryDelayMs(attempt, 1)), [1000, 4000, 16_000, 64_000, 256_000, 1_024_000, 3_600_000, 3_600_000]);
  assert.equal(retryDelayMs(1, 0), 500);
});

test("order codes avoid letters that look like numbers", () => {
  for (let index = 0; index < 500; index++) assert.match(newCode(), /^[0-9A-HJKMNP-TV-Z]{6}$/);
});

test("a production payment key stops the store, wherever it is", () => {
  for (const prefix of ["sk", "rk", "pk"]) assert.throws(() => parseConfig({ ...environment, SOMETHING: `${prefix}_live_abc` }), /refuses to start/);
  assert.doesNotThrow(() => parseConfig({ ...environment, SOMETHING: "sk_test_abc" }));
});

const randomSecret = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
const publicEnvironment = {
  ...environment,
  STORE_MODE: "public",
  STORE_URL: "https://shop.test/",
  DATABASE_URL: `postgres://app:${randomSecret()}@127.0.0.1:1/store`,
  LAB_DATABASE_URL: `postgres://app:${randomSecret()}@127.0.0.1:1/lab`,
  NOTICE_SECRET: randomSecret(),
  LIMIT_SECRET: randomSecret(),
  SHOP_SECRET: randomSecret(),
};

test("unsafe configuration stops the store", () => {
  const rejects = (base: Record<string, string>, changes: Record<string, string | undefined>) => assert.throws(() => parseConfig({ ...base, ...changes }), /Invalid configuration/, JSON.stringify(changes));
  rejects(environment, { STORE_URL: "http://shop.test" });
  rejects(environment, { INTERNAL_URL: "http://shop.test" });
  rejects(environment, { LAB_DATABASE_URL: environment.DATABASE_URL });
  rejects(environment, { NOTICE_SECRET: "short" });
  assert.equal(parseConfig({ ...environment, TRUSTED_PROXY: undefined }).TRUSTED_PROXY, "none");

  assert.equal(parseConfig(publicEnvironment).STORE_URL, "https://shop.test");
  rejects(publicEnvironment, { STORE_URL: "http://shop.test" });
  rejects(publicEnvironment, { TRUSTED_PROXY: undefined });
  rejects(publicEnvironment, { LIMIT_MULTIPLIER: "10" });
  rejects(publicEnvironment, { SHOP_SECRET: publicEnvironment.LIMIT_SECRET });
  rejects(publicEnvironment, { SHOP_SECRET: "a1".repeat(20) });
  rejects(publicEnvironment, { DATABASE_URL: "postgres://app:short@127.0.0.1:1/store" });
});

test("the contact address is optional, https and without credentials", () => {
  const read = (value: string | undefined) => parseConfig({ ...environment, CONTACT_URL: value }).CONTACT_URL;
  assert.equal(read(undefined), undefined);
  assert.equal(read(""), undefined);
  assert.equal(read("  "), undefined);
  assert.equal(read("https://contact.test/book"), "https://contact.test/book");
  for (const bad of ["http://contact.test", "javascript:alert(1)", "data:text/html,x", "//contact.test", "contact.test", "https://user:word@contact.test", "mailto:a@contact.test"]) assert.throws(() => read(bad), /Invalid configuration/, bad);
});

test("no value from .env.example is accepted in public", () => {
  const example = Object.fromEntries(readFileSync(new URL("../../.env.example", import.meta.url), "utf8").trim().split("\n").map((line) => line.split(/=(.*)/).slice(0, 2)));
  assert.doesNotThrow(() => parseConfig(example));
  for (const name of ["NOTICE_SECRET", "LIMIT_SECRET", "SHOP_SECRET", "DATABASE_URL", "LAB_DATABASE_URL"]) {
    assert.throws(() => parseConfig({ ...publicEnvironment, [name]: example[name] }), /Invalid configuration/, name);
  }
});

test("IPv6 visitors are grouped by /64", () => {
  assert.equal(groupAddress("2001:db8:1:2:aaaa::1"), groupAddress("2001:db8:1:2:bbbb:cccc:dddd:eeee"));
  assert.notEqual(groupAddress("2001:db8:1:2::1"), groupAddress("2001:db8:1:3::1"));
  assert.equal(groupAddress("::ffff:10.0.0.1"), "10.0.0.1");
  assert.equal(groupAddress("10.0.0.1"), "10.0.0.1");
});

test("internal errors reveal nothing", () => {
  assert.deepEqual(asRefusal(new Error("password in the message")).body, { error: "unavailable" });
  assert.deepEqual(asRefusal(Object.assign(new Error("lock"), { code: "55P03" })).body, { error: "busy", retryAfter: 2 });
  assert.equal(asRefusal(new Refusal("sold_out")).status, 409);
});
