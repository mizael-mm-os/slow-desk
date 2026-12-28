import { expect, test, type Page } from "@playwright/test";
import type { ShopView, Suggestion } from "../../src/contract.ts";
import { initialVariants } from "../../src/modules/catalog.ts";
import { noSideScroll, path, ready, shot, watchConsole } from "./support.ts";

const fits = (product: string, rule: string): Suggestion => ({ product, reason: { kind: "fits", rule } });
const together = (product: string, orders: number, of: number): Suggestion => ({ product, reason: { kind: "together", orders, of } });
const popular = (product: string, orders: number): Suggestion => ({ product, reason: { kind: "popular", orders, of: 223 } });

const SUGGESTIONS: Record<string, Suggestion[]> = {
  dripper: [fits("filters", "dripper"), together("mug", 36, 63), popular("notebook", 71)],
  filters: [fits("dripper", "filters"), popular("notebook", 71)],
  mug: [together("dripper", 36, 74), together("tray", 21, 74), popular("notebook", 71)],
  pen: [fits("refills", "pen"), together("notebook", 34, 58), popular("mug", 74)],
  lamp: [popular("mug", 74), popular("notebook", 71), popular("filters", 60)],
  tray: [],
};

async function open(page: Page, address: string, change: Partial<ShopView> = {}) {
  const view: ShopView = { variants: initialVariants(), reservedMinutes: 15, contactUrl: null, suggestions: SUGGESTIONS, learnedFrom: { orders: 300, generated: true }, ...change };
  await page.route("**/api/shop", (route) => route.fulfill({ json: view }));
  const loaded = page.waitForResponse("**/api/shop");
  await page.goto(address);
  await loaded;
  await ready(page);
}

for (const viewport of [{ width: 360, height: 780 }, { width: 1366, height: 768 }]) {
  test.describe(`${viewport.width}`, () => {
    test.use({ viewport });

    for (const locale of ["en", "pt"]) {
      test(`product and bag say why in ${locale}`, async ({ page }) => {
        const errors = watchConsole(page);
        await open(page, path(locale));
        await page.locator("#i-pen").click();
        await expect(page.locator(".pair li")).toHaveCount(2);
        await expect(page.locator(".pair li").nth(1)).toContainText(locale === "en" ? "In 34 of 58 orders with this item." : "Em 34 de 58 pedidos com este item.");
        await expect(page.locator(".pair .origin")).toHaveText(locale === "en" ? "From 300 generated orders" : "De 300 pedidos gerados");
        await page.locator(".pair").scrollIntoViewIfNeeded();
        await shot(page, `suggest-${viewport.width}-${locale}-product`);
        await page.locator(".pair summary").click();
        await expect(page.locator("#card-suggestions dt")).toHaveCount(5);
        await page.locator("#card-suggestions").scrollIntoViewIfNeeded();
        await shot(page, `suggest-${viewport.width}-${locale}-card`);
        await page.keyboard.press("Escape");

        await page.locator("#bagbtn").click();
        const rows = page.locator("#bag .pair li");
        await expect(rows).toHaveCount(2);
        await expect(rows.nth(0)).toContainText(locale === "en" ? "In 21 of 74 orders with Clay Mug." : "Em 21 de 74 pedidos com Caneca de Argila.");
        await expect(rows.nth(1)).toContainText(locale === "en" ? "In 71 of 223 orders in the last 90 days." : "Em 71 de 223 pedidos dos últimos 90 dias.");
        await expect(page.locator("#bag .pair > h3")).toHaveText(locale === "en" ? "Goes with it" : "Combina com");
        const pay = await page.locator("#bagbuy").boundingBox();
        expect(pay!.y + pay!.height).toBeLessThanOrEqual(viewport.height);
        const pair = await page.locator("#bag .pair").boundingBox();
        expect(pair!.y).toBeGreaterThanOrEqual(pay!.y + pay!.height);
        await shot(page, `suggest-${viewport.width}-${locale}-bag`);
        await noSideScroll(page);
        await rows.nth(0).locator(".add").click();
        await expect(page.locator(".count")).toHaveText("4");
        await expect(page.locator("#bagh")).toBeFocused();
        await expect(page.locator("#bag .pair")).not.toContainText(locale === "en" ? "Catch Tray" : "Porta-Tudo");
        expect(errors).toEqual([]);
      });
    }

    test("only popular items change the title, and the label stays", async ({ page }) => {
      await open(page, "/");
      await page.locator("#i-lamp").click();
      await expect(page.locator(".pair > h3")).toHaveText("Most ordered");
      await expect(page.locator(".pair li")).toHaveCount(1);
      await expect(page.locator(".pair li")).toContainText("Grid Notebook");
      await expect(page.locator(".pair .origin")).toBeVisible();
    });
  });
}

test("a rule alone carries no number", async ({ page }) => {
  await open(page, "/", { suggestions: { pen: [fits("refills", "pen")] } });
  await page.locator("#i-pen").click();
  await expect(page.locator(".pair li")).toHaveCount(1);
  await expect(page.locator(".pair .origin")).toHaveCount(0);
});

test("sold out products and empty lists are not suggested", async ({ page }) => {
  await open(page, "/", { variants: initialVariants().map((one) => (one.id === "refills" ? { ...one, available: 0 } : one)), suggestions: { pen: [fits("refills", "pen")], tray: [] } });
  for (const product of ["pen", "tray"]) {
    await page.locator(`#i-${product}`).click();
    await expect(page.locator("#pd")).toBeVisible();
    await expect(page.locator(".pair")).toHaveCount(0);
    await page.keyboard.press("Escape");
  }
});
