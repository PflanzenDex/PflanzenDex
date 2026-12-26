import type { Page } from "@playwright/test";
import { brokenWords, signInToApp } from "../../../support/display/display";
import { expect, test } from "../../../support/fixtures";
import { deferredOn } from "../../../support/deferred";

// US-QS-32 (issue 2779, SG-HEAD-01, SG-TYPE-01, SG-TYPE-02, SG-TYPE-04): the start page of each of the five tabs shows its title as
// the large title (Large Title, 34 px bold) in the content, the page's one h1. When the content scrolls and the large title has gone
// behind the top bar, the bar shows the title; at the top the bar shows none again. The bar never shows the product name.

const TABS = ["Heute", "Sammlung", "Entdecken", "Freunde", "Konto"];

/** The title's copy in the bar (`data-bar-title`): whether it is drawn now (visibility and opacity). */
async function barTitleShows(page: Page): Promise<boolean> {
  return page.locator("[data-app-bar-slot] [data-bar-title]").evaluate((el) => {
    const style = getComputedStyle(el);
    return style.visibility !== "hidden" && parseFloat(style.opacity) > 0.99;
  });
}

/** Makes the page tall enough to scroll, whatever the account holds: a spacer at the end of the content. */
async function makeTall(page: Page): Promise<void> {
  await page.evaluate(() => {
    const spacer = document.createElement("div");
    spacer.setAttribute("data-test-spacer", "");
    spacer.style.height = "3000px";
    document.querySelector("main")?.append(spacer);
  });
}

test("US-QS-32 · SG-HEAD-01 each tab start page shows the large title in the content and moves it into the bar on scroll and back at the top", async ({
  page,
  account,
}, info) => {
  test.skip(info.project.name !== "mobil", "the top bar shows below md, a phone width");
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 360, height: 640 });
  await signInToApp(page, account);
  const bar = page.getByRole("navigation", { name: "Navigation unten" });
  for (const tab of TABS) {
    const link = bar.getByRole("link", { name: tab });
    // A locked destination ("Freunde" of a new account) opens its lock page, a page pushed in the tab, not the start page (SG-NAV-06).
    if (/gesperrt/.test((await link.textContent()) ?? "")) continue;
    await link.click();
    // The visible h1 of the page: a part that stays mounted but hidden (the tasks of Heute under the first-plant guide) has none.
    const h1 = page.locator("main").getByRole("heading", { level: 1 });
    await expect(h1).toHaveCount(1);
    await expect(h1).toHaveText(tab);
    await page.evaluate(() => document.fonts.ready);
    const look = await h1.evaluate((el) => {
      const style = getComputedStyle(el);
      return { size: parseFloat(style.fontSize), weight: Number(style.fontWeight) };
    });
    // Large Title: 34 px (2.125 rem on a 16 px root), weight 700 (SG-TYPE-02, SG-TYPE-01).
    expect(look, `${tab}: the large title`).toEqual({ size: 34, weight: 700 });
    await expect(page.locator("[data-app-bar-slot] h1"), `${tab}: no h1 in the bar`).toHaveCount(0);
    await expect(page.getByRole("banner").getByText("PflanzenDéx")).toHaveCount(0);
    expect(await barTitleShows(page), `${tab}: the bar shows no title at the top`).toBe(false);
    await makeTall(page);
    await page.evaluate(() => window.scrollTo(0, 400));
    await expect
      .poll(() => barTitleShows(page), {
        message: `${tab}: the bar shows the title after the scroll`,
      })
      .toBe(true);
    await expect(page.locator("[data-app-bar-slot] [data-bar-title]")).toHaveText(tab);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect
      .poll(() => barTitleShows(page), {
        message: `${tab}: the bar hides the title back at the top`,
      })
      .toBe(false);
  }
});

test("US-QS-32 · SG-TYPE-04 at 200 % text the large title of every tab shrinks until its longest word fits the column, never below Title 2, and no word breaks inside itself", async ({
  page,
  account,
}, info) => {
  test.skip(!deferredOn("text-200"), "200 % text is deferred: run it with E2E_DEFERRED=text-200");
  test.skip(info.project.name !== "mobil", "the top bar shows below md, a phone width");
  test.setTimeout(180_000);
  await signInToApp(page, account);
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  const bar = page.getByRole("navigation", { name: "Navigation unten" });
  for (const width of [360, 393, 430]) {
    await page.setViewportSize({ width, height: 800 });
    for (const tab of TABS) {
      await bar.getByRole("link", { name: tab }).click();
      // The visible h1 of the page: a part that stays mounted but hidden (the tasks of Heute under the first-plant guide) has none.
      const h1 = page.locator("main").getByRole("heading", { level: 1 });
      await expect(h1).toHaveText(tab);
      await page.evaluate(() => document.fonts.ready);
      const where = `${tab} at ${width} px and 200 % text`;
      // The page replaces its title while it loads (the skeleton, then what the account's data brings): a title that just left
      // the document has no box and no font size. All checks run on one title, again until they hold together.
      await expect(page.locator("main [aria-busy='true']")).toHaveCount(0);
      await expect(async () => {
        const box = await h1.boundingBox();
        const view = page.viewportSize();
        expect(box && view && box.x + box.width <= view.width + 0.5, where).toBe(true);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          `${where}: no sideways scroll`,
        ).toBe(true);
        expect(await brokenWords(h1), `${where}: a word broken inside itself`).toEqual([]);
        // Title 2 is 1.375 rem: 44 px on the doubled root of 32 px. Large Title is 68 px.
        const size = await h1.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        expect(size, `${where}: font size`).toBeGreaterThanOrEqual(43.99);
        expect(size, `${where}: font size`).toBeLessThanOrEqual(68.01);
      }).toPass({ timeout: 10_000 });
    }
  }
});
