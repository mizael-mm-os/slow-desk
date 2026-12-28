import assert from "node:assert/strict";
import { after, test } from "node:test";
import { order, prepareDatabases, startStore, Visitor } from "./support.ts";

const { owner, urls, close } = await prepareDatabases("test_modes");
after(close);

const publicMode = { ...urls, STORE_MODE: "public", STORE_URL: "https://shop.test" };

test("without a trusted proxy, address headers are ignored", async () => {
  const store = await startStore(3212, { ...urls, TRUSTED_PROXY: "none", CONTACT_URL: "" });
  try {
    assert.equal((await new Visitor(store).send("/api/shop")).body.contactUrl, null);
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 32; attempt++) {
      const pretender = new Visitor(store, { "x-real-ip": `203.0.113.${attempt}`, "x-forwarded-for": `203.0.113.${attempt}` });
      statuses.push((await pretender.post("/api/orders", {})).status);
    }
    assert.deepEqual(statuses, [...Array(30).fill(400), 429, 429]);
  } finally {
    await store.stop();
  }
});

test("without the summary, the store opens and sells, only without suggestions", async () => {
  await owner.query("alter table suggestion rename to suggestion_away");
  const store = await startStore(3212, urls);
  try {
    const visitor = new Visitor(store);
    const { status, body } = await visitor.send("/api/shop");
    assert.equal(status, 200);
    assert.deepEqual([body.suggestions, body.learnedFrom], [{}, { orders: 0, generated: true }]);
    assert.equal((await visitor.send("/")).status, 200);
    assert.equal((await visitor.post("/api/orders", order())).status, 201);
  } finally {
    await store.stop();
    await owner.query("alter table suggestion_away rename to suggestion");
  }
});

test("in public, the store asks for https on every answer and locks the cookie", async () => {
  const store = await startStore(3212, { ...publicMode, CONTACT_URL: "https://contact.test/book" });
  try {
    const visitor = new Visitor(store);
    const looked = await visitor.send("/api/shop");
    assert.match(looked.headers.get("strict-transport-security") ?? "", /max-age=31536000/);
    assert.match(looked.headers.getSetCookie()[0]!, /Secure/);
    assert.equal(looked.body.contactUrl, "https://contact.test/book");
    assert.match((await visitor.send("/", { headers: { "x-forwarded-proto": "https" } })).headers.get("strict-transport-security") ?? "", /max-age=31536000/);
    assert.equal((await visitor.post("/api/orders", order())).status, 201);
  } finally {
    await store.stop();
  }
});

test("in public, an unset proxy or an example secret stops the start", async () => {
  const start = async (changes: Record<string, string | undefined>) => (await startStore(3212, { ...publicMode, ...changes })).stop();
  await assert.rejects(start({ TRUSTED_PROXY: undefined }), /TRUSTED_PROXY must be set/);
  await assert.rejects(start({ NOTICE_SECRET: "fake-value-with-at-least-32-characters" }), /looks like the example/);
});
