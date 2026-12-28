import { expect, test, type Page } from "@playwright/test";
import type { LabName } from "../../src/contract.ts";
import { buy, insistOnOwnRuns, noSideScroll, shot, watchConsole } from "./support.ts";

const AT = "2026-01-05T15:45:00.000Z";
const LABS: LabName[] = ["notices", "race", "tracking"];
const TEXT = {
  en: {
    note: "The lab is busy. This is the last real run, from",
    you: /\byou\b|\byour\b/i,
    titles: ["One payment. The bank tells the store three times.", "50 people want the last lamp.", "Five people buy. The report never hears about it."],
    just: "You just ran three real problems against a real database.",
    other: "Three real problems, run against a real database.",
    some: "Real problems, run against a real database.",
    results: "See the results",
    retry: "Try again",
    goOn: "Go on without this test",
    pending: "Not run yet",
  },
  pt: {
    note: "O laboratório está ocupado. Esta é a última rodada real, das",
    you: /\bvocê\b|\bseu\b/i,
    titles: ["Um pagamento. O banco avisou a loja três vezes.", "50 pessoas querem a última luminária.", "Cinco pessoas compram. O relatório não fica sabendo."],
    just: "Você acabou de rodar três problemas reais num banco de dados real.",
    other: "Três problemas reais, rodados num banco de dados real.",
    some: "Problemas reais, rodados num banco de dados real.",
    results: "Ver os resultados",
    retry: "Tentar de novo",
    goOn: "Seguir sem este teste",
    pending: "Ainda não rodou",
  },
};

async function borrow(page: Page, names: LabName[]) {
  for (const name of names) {
    await page.route(`**/api/lab/${name}`, async (route) => {
      const response = await route.fetch();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await route.fulfill({ response, json: { ...(await response.json()), replayed: true, at: AT, ...(name === "notices" ? { yourOrder: false } : {}) } });
    });
  }
}

const stayBusy = (page: Page, name: LabName) => page.route(`**/api/lab/${name}`, (route) => route.fulfill({ status: 503, json: { error: "busy", retryAfter: 1 } }));

async function enterTour(page: Page, address: string) {
  await page.goto(address);
  await buy(page);
  await page.locator("#meet").click();
}

for (const [locale, width, height] of [["en", 1366, 768], ["pt", 360, 780]] as const) {
  const text = TEXT[locale];
  const address = locale === "en" ? "/" : "/pt";
  test.describe(`${locale} ${width}`, () => {
    test.use({ viewport: { width, height } });

    test.describe("guided", () => {
      test.use({ storageState: { cookies: [], origins: [] } });

      test("a borrowed run is named from the first moment to the closing", async ({ page }) => {
        test.setTimeout(90_000);
        const errors = watchConsole(page, [/status of 503/]);
        await borrow(page, LABS);
        await enterTour(page, address);
        for (const [index, name] of LABS.entries()) {
          await expect(page.locator("#go")).toBeVisible();
          await page.waitForTimeout(200);
          await page.locator("#go").evaluate((button: HTMLElement) => {
            scrollTo({ top: 215, behavior: "instant" });
            button.click();
          });
          await expect(page.locator(".telling .link")).toBeVisible();
          await expect(page.locator(".last-run")).toContainText(text.note);
          await expect(page.locator(".last-run")).toBeInViewport({ ratio: 1, timeout: 2000 });
          await expect(page.locator("#lead")).toHaveText(text.titles[index]!);
          await expect(page.locator(".crowd .me")).toHaveCount(0);
          await shot(page, `honest-${width}-${name}-start`);
          await page.locator(".telling .link").click();
          await expect(page.locator(".verdict")).toBeVisible();
          expect(await page.locator(".tour").innerText()).not.toMatch(name === "notices" ? /You paid|Você pagou/ : text.you);
          await expect(page.locator(".fate")).toHaveCount(0);
          await expect(page.locator(".last-run")).toContainText(text.note);
          await expect(page.locator("#retry")).toHaveText(text.retry);
          await page.waitForTimeout(500);
          const [trail, title] = await Promise.all([page.locator(".trail ol").boundingBox(), page.locator("#lead").boundingBox()]);
          expect(title!.y).toBeGreaterThanOrEqual(trail!.y + trail!.height);
          await expect(page.locator("#next")).toBeInViewport({ ratio: 1 });
          await shot(page, `honest-${width}-${name}-end`);
          await noSideScroll(page);
          if (index === 2) await expect(page.locator("#next")).toHaveText(text.results);
          await page.locator("#next").click();
        }
        await expect(page.locator(".finale .say")).toHaveText(text.other);
        await expect(page.locator("#lines .head")).toHaveCount(1);
        await shot(page, `honest-${width}-closing`);
        await page.unrouteAll({ behavior: "ignoreErrors" });
        await insistOnOwnRuns(page);
        await page.locator("#redo").click();
        await expect(page.locator("#go")).toBeVisible();
        await page.locator("#go").click();
        await expect(page.locator(".telling .link")).toBeVisible();
        await expect(page.locator(".last-run")).toHaveCount(0);
        expect(errors).toEqual([]);
      });

      test("a busy lab lets the visitor try again or go on", async ({ page }) => {
        test.setTimeout(90_000);
        for (const name of LABS) await stayBusy(page, name);
        await enterTour(page, address);
        for (const name of LABS) {
          await page.locator("#go").click();
          await expect(page.locator(".note")).toBeVisible();
          await expect(page.locator("#go")).toHaveText(text.retry);
          await expect(page.locator(".note .link")).toHaveText(text.goOn);
          await page.waitForTimeout(500);
          const box = await page.locator(".note .link").boundingBox();
          expect(box!.y + box!.height).toBeLessThanOrEqual(width < 1024 ? height - 64 : height);
          if (name === "notices") await shot(page, `honest-${width}-busy`);
          await page.locator(".note .link").click();
        }
        await expect(page.locator(".finale .say")).toHaveText(text.some);
        await expect(page.locator(".pending")).toHaveText([text.pending, text.pending, text.pending]);
        await expect(page.locator(".verdict")).toHaveCount(0);
        await expect(page.locator("#redo")).toBeVisible();
        await shot(page, `honest-${width}-busy-closing`);
        await noSideScroll(page);
      });

      test("three runs of the visitor keep the personal closing", async ({ page }) => {
        test.setTimeout(90_000);
        await insistOnOwnRuns(page);
        await enterTour(page, address);
        for (let step = 0; step < 3; step += 1) {
          await page.locator("#go").click();
          await page.locator(".telling .link").click();
          await page.locator("#next").click();
        }
        await expect(page.locator(".finale .say")).toHaveText(text.just);
        await expect(page.locator("#redo")).toHaveCount(0);
        await expect(page.locator("#lines .head")).toHaveCount(4);
      });
    });

    test("free mode names the borrowed run and marks nobody", async ({ page }) => {
      await borrow(page, LABS);
      await page.goto(address);
      await buy(page);
      await page.locator("#go").click();
      await expect(page.locator(".last-run")).toContainText(text.note);
      await expect(page.locator("#lead")).toHaveText(text.titles[0]!);
      await expect(page.locator("#card")).toBeVisible();
      await page.locator("#tab-race").click();
      await page.locator("#go").click();
      await expect(page.locator(".last-run")).toContainText(text.note);
      await expect(page.locator("#card")).toBeVisible();
      await expect(page.locator(".crowd .me")).toHaveCount(0);
      await expect(page.locator(".fate")).toHaveCount(0);
      await expect(page.locator("#lines .head")).toHaveCount(1);
      await shot(page, `honest-${width}-free`);
    });

    test("free mode is not stuck when the lab is busy", async ({ page }) => {
      await stayBusy(page, "notices");
      await page.goto(address);
      await buy(page);
      await page.locator("#go").click();
      await expect(page.locator(".note .link")).toHaveText([text.retry, text.goOn]);
      await page.locator(".note .link").nth(1).click();
      await expect(page.locator("#tab-race")).toHaveAttribute("aria-pressed", "true");
    });
  });
}
