import { expect, test, type Page } from "@playwright/test";
import { initialVariants } from "../../src/modules/catalog.ts";
import { buy, noSideScroll, ready, shot, watchConsole } from "./support.ts";

const failed = [/Failed to load resource/];
const refuse = (page: Page, url: string, status: number, body: object) => page.route(url, (route) => route.fulfill({ status, json: body }));

for (const viewport of [{ width: 360, height: 780 }, { width: 1366, height: 768 }]) {
  test.describe(`${viewport.width}`, () => {
    test.use({ viewport });

    test("refusing the measurement is printed", async ({ page }) => {
      const errors = watchConsole(page);
      await page.goto("/");
      await buy(page, "refuse");
      await expect(page.locator("#lead")).toBeVisible();
      await expect(page.locator("#lines")).toContainText("Not counted, as you chose");
      await expect(page.locator("#lines")).not.toContainText("Sale counted");
      expect(errors).toEqual([]);
    });

    test("a transfer waits, survives a language change and confirms", async ({ page }) => {
      const errors = watchConsole(page);
      let hold = true;
      await page.route("**/api/orders/*", async (route) => {
        const response = await route.fetch();
        const order = await response.json();
        await route.fulfill({ response, json: hold ? { ...order, status: "awaiting" } : order });
      });
      await page.goto("/");
      await buy(page, "accept", "transfer");
      await expect(page.locator(".note")).toContainText("Your items are set aside.");
      await expect(page.locator("#buy")).toHaveAttribute("aria-disabled", "true");
      await shot(page, `state-${viewport.width}-waiting`);
      await page.locator("#lang").click();
      await expect(page.locator(".note")).toContainText("Seus itens estão reservados.");
      hold = false;
      await expect(page.locator("#lead")).toContainText("Seu pedido está pago");
      expect(errors).toEqual([]);
    });

    test("a declined card keeps the bag", async ({ page }) => {
      const errors = watchConsole(page);
      await page.goto("/");
      await buy(page, "accept", "declined");
      await expect(page.locator(".note")).toContainText("The card was declined.");
      await expect(page.locator(".count")).toHaveText("3");
      await expect(page.locator("#lines")).toContainText("Payment declined");
      await noSideScroll(page);
      await shot(page, `state-${viewport.width}-declined`);
      await page.locator(".note button").click();
      await page.locator("#pay .measure button").first().click();
      await expect(page.locator("#lead")).toBeVisible();
      expect(errors).toEqual([]);
    });

    test("sold out, new price, busy and a dropped connection have a way out", async ({ page }) => {
      const errors = watchConsole(page, failed);
      await page.goto("/");
      await ready(page);
      await refuse(page, "**/api/orders", 409, { error: "sold_out", variants: [{ id: "mug-green", product: "mug", option: "green", priceCents: 1800, available: 0 }] });
      await buy(page);
      await expect(page.locator(".note")).toContainText("Clay Mug");
      await shot(page, `state-${viewport.width}-sold-out`);
      await page.locator(".note button").click();
      await expect(page.locator(".count")).toHaveText("2");

      await page.unroute("**/api/orders");
      await refuse(page, "**/api/orders", 409, { error: "price_changed", variants: [{ id: "dripper", product: "dripper", option: null, priceCents: 3400, available: 14 }] });
      await buy(page);
      await expect(page.locator(".note")).toContainText("was $32, now $34");
      await shot(page, `state-${viewport.width}-price`);
      await page.locator(".note button").click();
      await expect(page.locator("#pay .tot")).toContainText("$43");
      await page.keyboard.press("Escape");

      await page.unroute("**/api/orders");
      await refuse(page, "**/api/orders", 503, { error: "busy", retryAfter: 60 });
      await buy(page);
      await expect(page.locator(".note")).toContainText("Try again in 60 seconds.");
      await shot(page, `state-${viewport.width}-busy`);

      await page.unroute("**/api/orders");
      const keys: string[] = [];
      await page.route("**/api/orders", (route) => {
        keys.push(route.request().postDataJSON().key);
        return route.abort();
      });
      await page.locator(".note button").click();
      await expect(page.locator(".note")).toContainText("The connection dropped.");
      await shot(page, `state-${viewport.width}-network`);
      await page.locator(".note button").click();
      await expect.poll(() => keys.length).toBe(4);
      expect(new Set(keys).size).toBe(1);
      expect(errors).toEqual([]);
    });

    test("a busy test says so on the stage", async ({ page }) => {
      const errors = watchConsole(page, failed);
      await page.goto("/");
      await buy(page);
      await refuse(page, "**/api/lab/notices", 503, { error: "busy", retryAfter: 5 });
      await page.locator("#go").click();
      await expect(page.locator(".note")).toContainText("The lab is busy right now.");
      await shot(page, `state-${viewport.width}-lab-busy`);
      expect(errors).toEqual([]);
    });

    test("a repeated result is shown as repeated", async ({ page }) => {
      await page.goto("/");
      await buy(page);
      await page.route("**/api/lab/notices", async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, json: { ...(await response.json()), replayed: true, yourOrder: false } });
      });
      await page.locator("#go").click();
      await expect(page.locator(".note")).toContainText("The lab is busy. This is the last real run, from");
      await expect(page.locator("#lines")).not.toContainText("Test: same notice");
      await shot(page, `state-${viewport.width}-replayed`);
    });

    test("an empty bag can be refilled", async ({ page }) => {
      await page.goto("/");
      await page.locator("#bagbtn").click();
      for (let left = 3; left > 0; left -= 1) await page.locator(".qty button").first().click();
      await expect(page.locator("#bag .none")).toBeVisible();
      await shot(page, `state-${viewport.width}-empty`);
      await page.locator("#bag .btn").click();
      await expect(page.locator("#bagbuy")).toBeFocused();
      await expect(page.locator(".count")).toHaveText("3");
    });
  });
}

const HOUR = 3600;
const VARIANTS = initialVariants();
for (const [address, waits] of [
  ["/", [
    [5, "One moment.", "Try again in 5 seconds."],
    [45, "One moment.", "Try again in 45 seconds."],
    [8 * 60, "Too many orders in a row from this connection.", "Try again in 8 minutes."],
    [20 * HOUR, "Too many orders in a row from this connection.", "Try again a little later."],
  ]],
  ["/pt", [
    [5, "Só um instante.", "Tente de novo em 5 segundos."],
    [45, "Só um instante.", "Tente de novo em 45 segundos."],
    [8 * 60, "Muitas compras seguidas nesta conexão.", "Tente de novo em 8 minutos."],
    [20 * HOUR, "Muitas compras seguidas nesta conexão.", "Tente de novo mais tarde."],
  ]],
] as const) {
  test(`the wait is said in a sensible way on ${address}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.route("**/api/shop", (route) => route.fulfill({ json: { variants: VARIANTS, reservedMinutes: 15, contactUrl: null, suggestions: {}, learnedFrom: { orders: 0, generated: true } } }));
    await page.route("**/api/receipt*", (route) => route.fulfill({ json: { lines: [], last: 0 } }));
    let retryAfter = 0;
    await page.route("**/api/orders", (route) => route.fulfill({ status: 429, json: { error: "too_many", retryAfter } }));
    await page.goto(address);
    for (const [seconds, title, again] of waits) {
      retryAfter = seconds;
      const refused = page.waitForResponse("**/api/orders");
      if (await page.locator(".note button").count()) await page.locator(".note button").click();
      else await buy(page);
      await refused;
      await expect(page.locator(".note b")).toHaveText(title);
      await expect(page.locator(".note p")).toHaveText(`${address === "/" ? "Nothing was charged and your bag is saved." : "Nada foi cobrado e sua sacola está guardada."} ${again}`);
      await expect(page.locator(".note button")).toBeVisible();
      await expect(page.locator(".count")).toHaveText("3");
      await shot(page, `state-360-wait-${address === "/" ? "en" : "pt"}-${seconds}`);
    }
  });
}

test("a very long wait never freezes the receipt or the confirmation", async ({ page }) => {
  const order = { code: "WAIT01", status: "awaiting", totalCents: 5900, items: [{ variant: "dripper", quantity: 1, unitCents: 3200 }], heldUntil: new Date(Date.now() + 900_000).toISOString() };
  const line = { id: 1, at: new Date().toISOString(), order: order.code, kind: "money_in", amountCents: 5900, count: null };
  const refusal = { status: 429, json: { error: "too_many", retryAfter: 20 * HOUR } };
  const asked = { receipt: 0, order: 0 };
  let limited = false;
  await page.clock.install();
  await page.route("**/api/shop", (route) => route.fulfill({ json: { variants: VARIANTS, reservedMinutes: 15, contactUrl: null, suggestions: {}, learnedFrom: { orders: 0, generated: true } } }));
  await page.route("**/api/orders", (route) => route.fulfill({ status: 201, json: order }));
  await page.route("**/api/orders/*/pay", (route) => {
    limited = true;
    return route.fulfill({ json: order });
  });
  await page.route("**/api/orders/WAIT01", (route) => {
    asked.order += 1;
    return route.fulfill(asked.order === 1 ? refusal : { json: { ...order, status: "paid" } });
  });
  await page.route("**/api/receipt*", (route) => {
    if (!limited) return route.fulfill({ json: { lines: [], last: 0 } });
    asked.receipt += 1;
    if (asked.receipt === 1) return route.fulfill(refusal);
    const after = Number(new URL(route.request().url()).searchParams.get("after"));
    return route.fulfill({ json: after < 1 ? { lines: [line], last: 1 } : { lines: [], last: after } });
  });
  await page.goto("/");
  await buy(page, "accept", "transfer");
  await expect.poll(() => asked.receipt).toBe(1);
  await expect(page.locator(".note")).toContainText("Your items are set aside.");
  for (let second = 0; second < 30; second += 1) await page.clock.runFor(1000);
  expect(asked).toEqual({ receipt: 1, order: 1 });
  await expect(page.locator("#lines .plus")).toHaveCount(0);
  for (let second = 0; second < 40; second += 1) await page.clock.runFor(1000);
  await expect(page.locator("#lines .plus")).toContainText("Money in the till");
  await expect(page.locator("#lead")).toBeVisible();
});

for (const [name, paidCents, resultCents, replayed, before, after] of [
  ["a lamp", 6800, 6800, false, "Send yours, for $68, 3 times", "Send yours, for $68, 3 times"],
  ["the set", 5900, 5900, false, "Send yours, for $59, 3 times", "Send yours, for $59, 3 times"],
  ["the result of someone else", 6800, 5900, true, "Send yours, for $68, 3 times", "Send one, for $59, 3 times"],
  ["no paid order", null, 5900, false, "Send one, for $59, 3 times", "Send one, for $59, 3 times"],
] as const) {
  test(`the notice carries the right amount: ${name}`, async ({ page }) => {
    const at = new Date().toISOString();
    const order = { code: "PAID01", status: "paid", totalCents: paidCents, items: [{ variant: "lamp", quantity: 1, unitCents: paidCents }], heldUntil: null };
    const lines = paidCents === null ? [] : [{ id: 1, at, order: order.code, kind: "money_in", amountCents: paidCents, count: null }];
    const result = {
      priceCents: resultCents,
      notices: [1, 2, 3].map((number) => ({ number, naive: "recorded", store: number === 1 ? "recorded" : "ignored" })),
      naive: { sales: 3, cents: resultCents * 3 },
      store: { sales: 1, cents: resultCents },
      ms: 40,
    };
    await page.route("**/api/shop", (route) => route.fulfill({ json: { variants: VARIANTS, reservedMinutes: 15, contactUrl: null, suggestions: {}, learnedFrom: { orders: 0, generated: true } } }));
    await page.route("**/api/orders/PAID01", (route) => route.fulfill({ json: order }));
    await page.route("**/api/receipt*", (route) => {
      const after = Number(new URL(route.request().url()).searchParams.get("after"));
      return route.fulfill({ json: after < 1 ? { lines, last: lines.length } : { lines: [], last: after } });
    });
    await page.route("**/api/lab/notices", (route) => route.fulfill({ json: { run: 1, at, replayed, yourOrder: paidCents !== null && !replayed, result } }));
    await page.addInitScript(() => {
      const idle = { stage: "idle", run: null, shown: 0, back: 0 };
      const visit = {
        phase: "stage",
        view: "notices",
        open: 1,
        waiting: null,
        attempt: null,
        met: true,
        you: 24,
        orders: {},
        paper: [],
        last: 0,
        labs: { notices: idle, race: idle, tracking: idle },
        runs: { notices: 0, race: 0, tracking: 0 },
      };
      sessionStorage.setItem("slow-desk-visit-5", JSON.stringify(visit));
    });
    await page.goto("/");
    await expect(page.locator(".lead")).toContainText(before);
    await page.locator("#go").click();
    await expect(page.locator("#card")).toBeVisible();
    await expect(page.locator(".slip.bad .big")).toHaveText(`$${(resultCents * 3) / 100}`);
    await expect(page.locator(".slip.good .big")).toHaveText(`$${resultCents / 100}`);
    await expect(page.locator(".lead")).toContainText(after);
    await shot(page, `state-amount-${name.replaceAll(" ", "-")}`);
  });
}

test("one dropped request is sent again with the same key", async ({ page }) => {
  await page.goto("/");
  const keys: string[] = [];
  await page.route("**/api/orders", async (route) => {
    keys.push(route.request().postDataJSON().key);
    if (keys.length === 1) await route.abort();
    else await route.continue();
  });
  await buy(page);
  await expect(page.locator("#lead")).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
  await expect(page.locator("#lines .plus")).toHaveCount(1);
});

test("the invitation follows the bag", async ({ page }) => {
  await page.goto("/pt");
  await expect(page.locator(".say")).toContainText("Compre o kit e tente quebrar a loja.");
  await page.locator("#i-pen").click();
  await page.locator("#add").click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".say")).toContainText("Compre e tente quebrar a loja.");
  await shot(page, "state-other-bag");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  test("the shelves stay readable", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("noscript p")).toBeVisible();
    await expect(page.locator(".item")).toHaveCount(9);
    await expect(page.locator("#i-lamp")).toContainText("Only 1 left");
    await shot(page, "state-390-no-script", true);
  });
});

test("the policy carries a fresh nonce", async ({ request }) => {
  const policies = await Promise.all([request.get("/"), request.get("/")]);
  const [first, second] = policies.map((response) => response.headers()["content-security-policy"] ?? "");
  expect(first).toMatch(/script-src 'self' 'nonce-/);
  expect(first).not.toContain("unsafe-inline");
  expect(first).not.toBe(second);
});
