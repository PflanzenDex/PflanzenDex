import type { Page } from "@playwright/test";
import { signInToApp } from "../../../support/display/display";
import { axeReport } from "../../../support/axe";
import { expect, test } from "../../../support/fixtures";
import { boxOf, settleOverview, tasksRegion, type Box } from "./today-layout.parts";
import { answerOverview } from "./today-overview";

// US-QS-15, SG-LIST-01, SG-LIST-02 (issue 2702): with unseen news Heute shows the banner "Neu in PflanzenDéx" (the state after
// every update). The banner stands at the top of the one marked scroll region, with the further tasks, and takes its room from
// it: the frame does not scroll next to the region, and the tasks stay reachable inside it.

/** The key of the lines this device has seen (US-QS-27): an empty list makes every line unseen, so the banner shows. */
const NEWS_SEEN = "pflanzendex.news-seen-lines";

type Scrollers = { regions: number; unmarked: string[] };

/**
 * The marked scroll regions that are shown, and every other box that scrolls its content: an element with `overflow-y: auto`
 * or `scroll` whose content is taller than it, and the page itself. A box that could scroll but has no content past its edge
 * is not a scroller.
 */
async function scrollersOf(page: Page): Promise<Scrollers> {
  return page.evaluate(() => {
    const shown = (el: Element) => el.getClientRects().length > 0;
    const name = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}`;
    const regions = Array.from(document.querySelectorAll("[data-scroll-region]")).filter(shown);
    const unmarked = Array.from(document.querySelectorAll("body *"))
      .filter((el) => !el.hasAttribute("data-scroll-region") && shown(el))
      .filter((el) => /^(auto|scroll)$/.test(getComputedStyle(el).overflowY))
      .filter((el) => el.scrollHeight > el.clientHeight + 1)
      .map((el) => `${name(el)} ${el.scrollHeight} px of content in ${el.clientHeight} px`);
    const page = document.scrollingElement;
    if (page && page.scrollHeight > page.clientHeight + 1)
      unmarked.push(`the page ${page.scrollHeight} px of content in ${page.clientHeight} px`);
    return { regions: regions.length, unmarked };
  });
}

/** Whether the box lies inside the other (0.5 px for the rounding of a box). */
const inside = (box: Box, outer: Box): boolean =>
  box.y >= outer.y - 0.5 && box.y + box.height <= outer.y + outer.height + 0.5;

/**
 * With the banner on Heute (SG-LIST-01, SG-LIST-02): it shows inside the one marked region, nothing else scrolls, the region
 * ends above the bottom bar, and the first further task is reachable in it: whole in view once the region scrolls to it. At a
 * window that leaves room for the banner and a row (`rowAtLoad`) the row is whole in view at load.
 */
async function expectBannerInRegion(page: Page, size: string, rowAtLoad: boolean): Promise<void> {
  const banner = page.getByRole("status").filter({ hasText: "Neu in PflanzenDéx" });
  await expect(banner, `${size}: the banner shows`).toBeVisible();
  const { regions, unmarked } = await scrollersOf(page);
  expect(regions, `${size}: the marked scroll regions`).toBe(1);
  expect(unmarked, `${size}: boxes that scroll without a marker`).toEqual([]);
  const region = tasksRegion(page);
  // The check before may have scrolled the region: the load shows its top.
  await region.evaluate((el) => el.scrollTo({ top: 0 }));
  const area = await boxOf(region);
  const bar = await boxOf(page.locator("nav[data-bottom-bar]"));
  expect(area.y + area.height, `${size}: the region ends above the bottom bar`).toBeLessThanOrEqual(
    bar.y + 0.5,
  );
  expect(inside(await boxOf(banner), area), `${size}: the banner is inside the region`).toBe(true);
  const row = page.getByRole("list", { name: "Weitere Aufgaben" }).getByRole("listitem").first();
  if (rowAtLoad)
    expect(
      inside(await boxOf(row), area),
      `${size}: the first task row is whole in view at load`,
    ).toBe(true);
  await row.scrollIntoViewIfNeeded();
  expect(
    inside(await boxOf(row), await boxOf(region)),
    `${size}: the first task row is whole in view once the region scrolls to it`,
  ).toBe(true);
}

test.describe("US-QS-15 Heute with the banner Neu in PflanzenDéx", () => {
  test("US-QS-15 · SG-LIST-01: with the banner at 360 px the banner takes its room from the one region and no other box scrolls (issue 2702)", async ({
    page,
    account,
  }, info) => {
    test.skip(
      info.project.name !== "mobil",
      "a phone width: the desktop project is not sized for 360 px",
    );
    await answerOverview(page);
    await page.addInitScript((key) => window.localStorage.setItem(key, "[]"), NEWS_SEEN);
    await signInToApp(page, account);
    // At 640 px the region is 190 px high: the banner (146 px), the heading and a row (63 px) do not fit together, so the row comes by scrolling.
    for (const [width, height, rowAtLoad] of [
      [360, 640, false],
      [360, 716, true],
    ] as const) {
      await page.setViewportSize({ width, height });
      await settleOverview(page);
      await expectBannerInRegion(page, `${width}x${height}`, rowAtLoad);
    }
    // The banner in the scroll region keeps the page free of serious findings (the region is a named tab stop, WCAG 2.1.1).
    await axeReport(page, info, "heute-news-banner", { blocking: true });
  });
});
