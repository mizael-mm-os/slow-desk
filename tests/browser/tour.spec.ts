import { expect, test, type Page } from "@playwright/test";
import { buy, insistOnOwnRuns, noSideScroll, path, ready, shot, watchConsole, WIDTHS } from "./support.ts";

test.beforeEach(({ page }) => insistOnOwnRuns(page));

test.use({ storageState: { cookies: [], origins: [] } });

const LAST = { en: ["Without protection, the store would report $118 that never came in.", /owe .*lamp|got lucky/, "Without protection, the store would think it sold nothing."], pt: ["Sem proteção, a loja contaria US$\u00a0118 que nunca entraram.", /devendo luminária|teve sorte/, "Sem proteção, a loja acharia que não vendeu nada."] };

async function onlyOnePlaceToPress(page: Page) {
  await expect(page.locator(".ringed:visible")).toHaveCount(1);
  const box = await page.locator(".ringed").boundingBox();
  const bottom = page.viewportSize()!.width < 1024 ? 64 : 0;
  expect(box!.y).toBeGreaterThanOrEqual(90);
  expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height - bottom);
}

async function trailStays(page: Page) {
  const { width, height } = page.viewportSize()!;
  if (width >= 560) return;
  const [trail, title, coach] = await Promise.all([page.locator(".trail ol").boundingBox(), page.locator("#lead").boundingBox(), page.locator(".move .coach").boundingBox()]);
  expect(trail!.y).toBeGreaterThanOrEqual(88);
  expect(title!.y).toBeGreaterThanOrEqual(trail!.y + trail!.height);
  expect(coach!.y + coach!.height).toBeLessThanOrEqual(height - 64);
}

async function storesFit(page: Page) {
  const { width, height } = page.viewportSize()!;
  if (width < 1024) return;
  const boxes = await page.locator(".scene .slip").evaluateAll((all) => all.map((one) => one.getBoundingClientRect().bottom));
  expect(boxes).toHaveLength(2);
  for (const bottom of boxes) expect(bottom).toBeLessThanOrEqual(height);
}

const mine = (page: Page) => page.locator(".crowd").evaluateAll((crowds) => crowds.map((crowd) => [...crowd.children].findIndex((seat) => seat.classList.contains("me"))));

for (const locale of ["en", "pt"] as const) {
  for (const theme of ["light", "dark"] as const) {
    for (const viewport of WIDTHS) {
      const name = `tour-${viewport.width}-${locale}-${theme}`;
      test.describe(name, () => {
        test.use({ viewport });
        test("tells the whole story once", async ({ page, context }) => {
          test.setTimeout(90_000);
          const errors = watchConsole(page);
          if (theme === "dark") await context.addCookies([{ name: "theme", value: "dark", domain: "127.0.0.1", path: "/" }]);
          await page.goto(path(locale));
          await ready(page);
          await onlyOnePlaceToPress(page);
          await shot(page, `${name}-1-buy`);
          await buy(page);
          await expect(page.locator("#meet")).toBeVisible();
          await page.waitForTimeout(3000);
          await onlyOnePlaceToPress(page);
          await expect(page.locator(".front h3")).toHaveCount(2);
          await shot(page, `${name}-1-meeting`);
          await noSideScroll(page);
          await page.locator("#meet").click();
          for (const [index, lab] of ["notices", "race", "tracking"].entries()) {
            await expect(page.locator("#go")).toBeVisible();
            await page.waitForTimeout(450);
            await onlyOnePlaceToPress(page);
            await storesFit(page);
            await trailStays(page);
            await shot(page, `${name}-${index + 2}-${lab}-a`);
            const place = lab === "race" ? await mine(page) : [];
            await page.locator("#go").click();
            const caption = page.locator(".caption");
            await expect(page.locator(".telling .link")).toBeVisible();
            await page.waitForTimeout(lab === "notices" ? 600 : 2400);
            await shot(page, `${name}-${index + 2}-${lab}-b`);
            await page.waitForTimeout(2000);
            await expect(caption).toBeVisible();
            if (lab === "notices") {
              const stamp = page.locator(".scene .good .fresh > span").last();
              await expect(stamp).toBeVisible();
              await page.waitForTimeout(400);
              const [label, mark, slip] = await Promise.all([page.locator(".scene .good .fresh > span").first().boundingBox(), stamp.boundingBox(), page.locator(".scene .good").boundingBox()]);
              expect(mark!.x).toBeGreaterThanOrEqual(label!.x + label!.width - 2);
              expect(mark!.x + mark!.width).toBeLessThanOrEqual(slip!.x + slip!.width);
            }
            await shot(page, `${name}-${index + 2}-${lab}-c`);
            await expect(page.locator(".verdict")).toBeVisible();
            await page.waitForTimeout(450);
            await expect(page.locator("#lead")).toHaveText(LAST[locale][index]!);
            await expect(page.locator("#next")).toBeFocused();
            await onlyOnePlaceToPress(page);
            await storesFit(page);
            await trailStays(page);
            if (lab === "race") {
              expect(await mine(page)).toEqual(place);
              await expect(page.locator(".fate")).toHaveCount(2);
            }
            await shot(page, `${name}-${index + 2}-${lab}-d`);
            await noSideScroll(page);
            await page.locator("#next").click();
          }
          await expect(page.locator(".proofs li")).toHaveCount(3);
          await page.waitForTimeout(450);
          await shot(page, `${name}-5-finale`);
          await shot(page, `${name}-5-finale-whole`, true);
          await noSideScroll(page);
          const inside = await page.locator(".finale").evaluate((box) => [...box.querySelectorAll("*")].every((one) => one.getBoundingClientRect().right <= box.getBoundingClientRect().right + 1));
          expect(inside).toBe(true);
          const covered = await page.locator(".proofs li").evaluateAll((cards) =>
            cards.some((card) => {
              const stamp = card.querySelector(".verdict")!.getBoundingClientRect();
              return [...card.querySelectorAll("dt, dd")].some((one) => {
                const range = document.createRange();
                range.selectNodeContents(one);
                const text = range.getBoundingClientRect();
                return text.left < stamp.right && text.right > stamp.left && text.top < stamp.bottom && text.bottom > stamp.top;
              });
            }),
          );
          expect(covered).toBe(false);
          await page.locator("#i-pen").click();
          await expect(page.locator(".pair li").first()).toBeVisible();
          await page.keyboard.press("Escape");
          expect(errors).toEqual([]);
        });
      });
    }
  }
}

async function playedTour(page: Page) {
  await page.locator("#meet").press("Enter");
  for (const last of [false, false, true]) {
    await page.locator("#go").press("Enter");
    await page.locator(".telling .link").press("Enter");
    await expect(page.locator(".verdict")).toBeVisible();
    await expect(page.locator("#next")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator(last ? ".proofs" : "#go")).toBeVisible();
  }
}

test("runs from the keyboard, skips each replay and offers the contact", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watchConsole(page);
  await page.route("**/api/shop", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), contactUrl: "https://example.com/contact" } });
  });
  await page.goto("/");
  await page.locator("#i-pen").click();
  await expect(page.locator("#pd")).toBeVisible();
  await expect(page.locator(".pair")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.locator("#buy").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#payh")).toBeFocused();
  await page.locator("#pay .measure button").first().press("Enter");
  await expect(page.locator("#lead")).toBeFocused();
  await playedTour(page);
  await expect(page.locator("#contact")).toHaveAttribute("href", "https://example.com/contact");
  await page.locator("#free").press("Enter");
  await expect(page.locator("#ideas li")).toHaveCount(4);
  await expect(page.locator(".trail")).toHaveCount(0);
  await expect(page.locator("#buy")).toBeVisible();
  await shot(page, "tour-ideas");
  await page.reload();
  await expect(page.locator(".trail")).toHaveCount(0);
  await page.locator(".rewatch").click();
  await expect(page.locator(".trail")).toBeVisible();
  await expect(page.locator("#buy")).toBeFocused();
  expect(errors).toEqual([]);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("hides the contact when there is no address", async ({ page }) => {
  test.setTimeout(90_000);
  await page.route("**/api/shop", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), contactUrl: null } });
  });
  await page.goto("/");
  await buy(page);
  await playedTour(page);
  await expect(page.locator("#contact")).toHaveCount(0);
  await expect(page.locator(".ringed")).toHaveCount(1);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("can be skipped at any moment", async ({ page }) => {
  await page.goto("/");
  await buy(page);
  await page.locator("#meet").click();
  await page.locator("#go").click();
  await expect(page.locator(".telling .link")).toBeVisible();
  await page.locator("#skip").click();
  await expect(page.locator(".tabs")).toBeVisible();
  await expect(page.locator(".slip.bad .big")).toContainText("177");
  await expect(page.locator("#tab-tracking")).not.toHaveAttribute("aria-disabled", "true");
});

test.describe("with less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("tells the same story without flying pieces", async ({ page }) => {
    await page.goto("/");
    await buy(page);
    await page.locator("#meet").click();
    await page.locator("#go").click();
    await expect(page.locator(".caption")).toContainText("The bank says");
    await expect(page.locator(".flyer:visible")).toHaveCount(0);
    expect(await page.evaluate(() => document.getAnimations().filter((one) => one.playState === "running").length)).toBe(0);
    await expect(page.locator(".verdict")).toBeVisible();
  });
});

test("a busy lab is asked once more before giving up", async ({ page }) => {
  await page.goto("/");
  await buy(page);
  let asked = 0;
  await page.route("**/api/lab/notices", async (route) => {
    asked += 1;
    if (asked === 1) await route.fulfill({ status: 503, json: { error: "busy", retryAfter: 1 } });
    else await route.continue();
  });
  await page.locator("#meet").click();
  await page.locator("#go").click();
  await expect(page.locator(".verdict")).toBeVisible({ timeout: 20_000 });
  expect(asked).toBe(2);
});

test("captions stay under twelve words", async () => {
  const { en } = await import("../../src/i18n/en.ts");
  const { pt } = await import("../../src/i18n/pt.ts");
  for (const copy of [en, pt]) {
    const price = copy.usd(5900);
    const { notices, race, tracking } = copy.tour;
    const flags = [true, false];
    const captions = [
      ...flags.flatMap((first) => flags.flatMap((last) => flags.flatMap((naive) => flags.flatMap((store) => flags.map((yours) => notices.caption({ yours, price, first, last, naive, store, sales: 3 })))))),
      ...race.captions.map((caption) => caption(49)),
      ...tracking.captions.map((caption) => caption(price)),
      ...Object.values(copy.tour.scenes).flatMap((scene) => [scene.title, scene.last, scene.coach, scene.asking, scene.stamp]),
      copy.tour.meeting.title,
      copy.tour.meeting.coach,
      ...Object.values(copy.lab.ways).flatMap((way) => [way.naive, way.store]),
      ...Object.values(copy.lab.fate),
      notices.after(price),
      race.after(10),
      tracking.after,
    ];
    for (const caption of captions) expect(caption.split(/\s+/).length, caption).toBeLessThanOrEqual(12);
  }
});
