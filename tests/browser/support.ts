import { expect, type Page } from "@playwright/test";

export const WIDTHS = [
  { width: 360, height: 780 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];

export const path = (locale: string) => (locale === "pt" ? "/pt" : "/");

export function watchConsole(page: Page, expected: RegExp[] = []) {
  const errors: string[] = [];
  const keep = (text: string) => {
    if (!expected.some((pattern) => pattern.test(text))) errors.push(text);
  };
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") keep(`${message.type()}: ${message.text()}`);
  });
  page.on("pageerror", (error) => keep(String(error)));
  return errors;
}

export async function noSideScroll(page: Page) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(extra).toBeLessThanOrEqual(0);
}

export async function ready(page: Page) {
  await page.waitForFunction(() => getComputedStyle(document.body).marginTop === "0px" && document.fonts.status === "loaded" && document.fonts.check("800 40px 'Bricolage Grotesque'"));
}

export async function shot(page: Page, name: string, fullPage = false) {
  await page.screenshot({ path: `captures/${name}.png`, fullPage });
}

export async function buy(page: Page, choice: "accept" | "refuse" = "accept", way = "card") {
  await page.locator("#buy").click();
  await page.locator(`#pay input[value=${way}]`).check();
  await page.locator("#pay .measure button").nth(choice === "accept" ? 0 : 1).click();
}

export async function pressMain(page: Page) {
  await page.locator("#go:visible, #go-mid:visible").first().click();
}

export async function insistOnOwnRuns(page: Page) {
  await page.route("**/api/lab/*", async (route) => {
    let response = await route.fetch();
    for (let tries = 0; tries < 6; tries += 1) {
      const run = await response.json();
      if (response.ok() && !run.replayed) break;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      response = await route.fetch();
    }
    await route.fulfill({ response });
  });
}
