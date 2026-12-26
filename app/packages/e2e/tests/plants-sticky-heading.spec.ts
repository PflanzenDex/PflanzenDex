import {
  createLocation,
  expect,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../support/fixtures";
import { createPlant } from "../support/new-plant";
import type { Page } from "@playwright/test";

// SG-LIST-06, US-QS-32 (issue 3276, finding 2): on a phone the group heading of the plants list sticks right below the top
// bar. No part of a row shows between the two, neither after scrolling nor after the system's Back to the scrolled list.

/** Whether the heading is stuck, and the distance in px from the bottom of the top bar to its top. */
async function headingBelowTopBar(page: Page): Promise<{ stuck: boolean; gap: number }> {
  return page.evaluate(() => {
    const bar = document.querySelector("header");
    const heading = document.querySelector<HTMLElement>("[data-group-heading]");
    if (!bar || !heading) return { stuck: false, gap: Number.NaN };
    const top = heading.getBoundingClientRect().top;
    return {
      stuck: Math.abs(top - Number.parseFloat(getComputedStyle(heading).top)) < 0.5,
      gap: top - bar.getBoundingClientRect().bottom,
    };
  });
}

/** The heading is stuck, and it touches the bar. */
async function expectHeadingAtTopBar(page: Page): Promise<void> {
  await expect.poll(async () => (await headingBelowTopBar(page)).stuck).toBe(true);
  // Neither a slot above the heading nor a heading that slid under the bar.
  expect(Math.abs((await headingBelowTopBar(page)).gap)).toBeLessThan(0.5);
}

const scrolled = (page: Page) => page.evaluate(() => window.scrollY);

test("US-QS-32 · SG-LIST-06 no row shows between the top bar and the stuck heading of the plants list", async ({
  page,
  account,
}) => {
  test.skip(test.info().project.name !== "mobil", "the top bar is a phone's (below lg)");
  test.setTimeout(240_000);
  // Short (30 rem, still a tall window) and five plants: the page scrolls far enough for the heading to stick.
  await page.setViewportSize({ width: 360, height: 480 });
  await signIn(page, account);
  await createLocation(page, "Fensterbank");
  for (let plant = 0; plant < 5; plant += 1) {
    await proposeSpecies(page, uniqueLatin("Stickya"));
    await createPlant(page, { location: "Fensterbank" });
  }
  await page.goto("/collection?view=plants");
  await expect(page.locator("[data-group-heading]").first()).toBeVisible();

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expectHeadingAtTopBar(page);

  // Into a plant and back by the system's Back: the same list at the same place.
  const before = await scrolled(page);
  await page.getByRole("grid", { name: "Pflanzen" }).getByRole("link").last().click();
  await expect(page.getByRole("tab", { name: "Überblick" })).toBeVisible();
  await page.goBack();
  await expect.poll(() => scrolled(page)).toBe(before);
  await expectHeadingAtTopBar(page);
});
