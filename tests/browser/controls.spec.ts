import { expect, test, type Page } from "@playwright/test";
import { buy, insistOnOwnRuns, watchConsole } from "./support.ts";

test.beforeEach(({ page }) => insistOnOwnRuns(page));

test("keyboard opens a product, picks a color and returns the focus", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/");
  await page.locator("#i-mug").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#pdh")).toBeFocused();
  await page.locator("#pd input[value=mug-sand]").focus();
  await page.keyboard.press("Space");
  await page.locator("#add").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#add")).toHaveText("Added. See the bag");
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).toHaveCount(0);
  await expect(page.locator("#i-mug")).toBeFocused();
  await expect(page.locator(".count")).toHaveText("4");
  expect(errors).toEqual([]);
});

test("language and theme keep the bag, the stage and the receipt", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/");
  await page.locator("#theme").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await buy(page);
  await expect(page.locator("#lead")).toBeVisible();
  await page.locator("#go").click();
  await expect(page.locator("#card")).toBeVisible();
  await expect(page.locator("#lines .r").filter({ hasText: "Message 3" })).toBeVisible();
  await page.locator("#lang").click();
  await expect(page).toHaveURL(/\/pt$/);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("#card")).toContainText("A decisão");
  await expect(page.locator("#lines")).toContainText("Pedido criado");
  await expect(page.locator("#lines")).toContainText(/Aviso 3: (mesma venda, ignorado|venda registrada)/);
  expect(errors).toEqual([]);
});

test("a reload never shows the first screen again", async ({ page }) => {
  await page.goto("/");
  await buy(page);
  await expect(page.locator("#lead")).toBeVisible();
  await page.route("**/_next/static/**/*.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  await page.locator("#lang").click({ noWaitAfter: true });
  await page.waitForURL(/\/pt$/, { waitUntil: "commit" });
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toBeHidden();
  await expect(page.locator("#lead")).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-resuming", "");
});

test("the sale counts down the stock and the receipt comes back after a reload", async ({ page }) => {
  await page.goto("/");
  await buy(page);
  await expect(page.locator("#lead")).toBeVisible();
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(page.locator("#lines")).toContainText("Money in the till");
  await expect(page.locator("#lines")).toContainText("Clay Mug, green");
  const gap = await page.locator("#roll").evaluate((roll) => roll.scrollHeight - roll.clientHeight - roll.scrollTop);
  expect(gap).toBeLessThan(2);
  await page.locator("#i-dripper").click();
  await expect(page.locator("#pd .stock")).toHaveText("13 in stock");
});

async function bagOnlyTheLamp(page: Page) {
  await page.goto("/");
  await page.locator("#bagbtn").click();
  for (let left = 3; left > 0; left -= 1) await page.locator(".qty button").first().click();
  await page.keyboard.press("Escape");
  await page.locator("#i-lamp").click();
  await page.locator("#add").click();
  await page.keyboard.press("Escape");
}

for (const [name, way, button, orders] of [
  ["the same card", "card", 0, 1],
  ["a transfer", "transfer", 0, 2],
  ["another measurement choice", "card", 1, 2],
] as const) {
  test(`the last lamp survives a declined card, then ${name}`, async ({ page }) => {
    const errors = watchConsole(page);
    await bagOnlyTheLamp(page);
    await buy(page, "accept", "declined");
    await expect(page.locator(".note")).toContainText("The card was declined.");
    await expect(page.locator("#i-lamp")).toContainText(/Held for you until \d/);
    await page.locator(".note button").click();
    await page.locator(`#pay input[value=${way}]`).check();
    await page.locator("#pay .measure button").nth(button).click();
    await expect(page.locator("#lead")).toBeVisible({ timeout: 25_000 });
    await expect(page.locator("#lines .head")).toHaveCount(orders);
    await expect(page.locator("#lines .plus")).toHaveCount(1);
    await expect(page.locator("#i-lamp")).toContainText("Sold out");
    expect(errors).toEqual([]);
  });
}

test("an unreadable address is refused", async ({ request }) => {
  const response = await request.get("/api/orders/%E0");
  expect(response.status()).toBe(400);
  expect(await response.json()).toEqual({ error: "invalid" });
});

test("the real shop suggests by rule first and says why", async ({ page }) => {
  await page.goto("/");
  await page.locator("#i-pen").click();
  const rows = page.locator(".pair li");
  await expect(rows.first()).toContainText("Pen Refills");
  await expect(rows.first()).toContainText("These refills fit this pen.");
  expect(await rows.count()).toBeLessThanOrEqual(2);
  for (const row of await rows.all()) await expect(row.locator(".why")).not.toBeEmpty();
  await rows.first().locator(".add").click();
  await expect(page.locator(".count")).toHaveText("4");
  await expect(page.locator(".pair")).not.toContainText("Pen Refills");
});

test("touch targets reach 44 pixels", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/");
  await page.locator("#bagbtn").click();
  const small = await page.locator("button:visible, a:visible").evaluateAll((all) =>
    all.filter((one) => one.getBoundingClientRect().height < 44 || one.getBoundingClientRect().width < 44).map((one) => one.outerHTML.slice(0, 80)),
  );
  expect(small).toEqual([]);
});
