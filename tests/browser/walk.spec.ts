import { expect, test } from "@playwright/test";
import { buy, insistOnOwnRuns, noSideScroll, path, pressMain, ready, shot, watchConsole, WIDTHS } from "./support.ts";

test.beforeEach(({ page }) => insistOnOwnRuns(page));

for (const locale of ["en", "pt"]) {
  for (const theme of ["light", "dark"] as const) {
    for (const viewport of WIDTHS) {
      const name = `${viewport.width}-${locale}-${theme}`;
      test.describe(name, () => {
        test.use({ viewport, colorScheme: theme });
        test("buys the set and runs the three problems", async ({ page }) => {
          const errors = watchConsole(page);
          await page.goto(path(locale));
          await ready(page);
          await expect(page.locator("html")).toHaveAttribute("lang", locale === "pt" ? "pt-BR" : "en");
          await shot(page, `${name}-01-start`);
          await shot(page, `${name}-00-whole`, true);
          await noSideScroll(page);

          await page.locator("#i-dripper").click();
          await expect(page.locator("#pd")).toBeVisible();
          await shot(page, `${name}-02-product`);
          await page.keyboard.press("Escape");
          await page.locator("#bagbtn").click();
          await shot(page, `${name}-03-bag`);
          await page.keyboard.press("Escape");
          await page.locator("#buy").click();
          await shot(page, `${name}-04-pay`);
          await page.keyboard.press("Escape");
          await expect(page.locator("dialog")).toHaveCount(0);

          await buy(page);
          await expect(page.locator("#lead")).toBeVisible();
          await expect(page.locator("#lines .plus .amt").first()).toHaveText(/\+(US)?\$\s?59[.,]00/);
          await shot(page, `${name}-05-paid`);
          await noSideScroll(page);

          await page.locator("#go").click();
          await expect(page.locator("#card")).toBeVisible();
          await expect(page.locator(".slip.bad .big")).toContainText("177");
          await expect(page.locator(".slip.good .big")).toContainText("59");
          await page.waitForTimeout(2500);
          await shot(page, `${name}-06-notices`);
          await pressMain(page);
          await page.locator("#go").click();
          await expect(page.locator("#card")).toBeVisible();
          await expect(page.locator(".slip.good .big")).toHaveText("1");
          await page.waitForTimeout(1200);
          await shot(page, `${name}-07-race`);
          for (const box of await page.locator(".people").all()) {
            const crowd = await box.locator(".crowd").boundingBox();
            const fate = await box.locator(".fate").boundingBox();
            expect(fate!.y).toBeGreaterThanOrEqual(crowd!.y + crowd!.height);
          }
          if (viewport.width >= 1024) {
            const box = await page.locator(".took:visible").boundingBox();
            expect((box?.y ?? viewport.height) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport.height);
          }
          await pressMain(page);
          await page.locator("#go").click();
          await expect(page.locator("#card")).toBeVisible();
          await expect(page.locator(".slip.bad .big")).toHaveText(/^(US)?\$0$/);
          await shot(page, `${name}-08-down`);
          await pressMain(page);
          await expect(page.locator(".slip.good .big")).toContainText("295");
          await page.waitForTimeout(1500);
          await shot(page, `${name}-09-back`);
          await shot(page, `${name}-10-whole-stage`, true);
          await noSideScroll(page);
          expect(errors).toEqual([]);
        });
      });
    }
  }
}
