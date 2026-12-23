import { expect, type Locator, type Page } from "@playwright/test";

// The helpers of the layout specs of "Heute" (today-layout.spec.ts, today-banner.spec.ts): boxes, the tile that loads last, the one
// scroll region and the settle after a change of the size.

export type Box = { x: number; y: number; width: number; height: number };

export const boxOf = async (locator: Locator): Promise<Box> => {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  if (!box) throw new Error("the element has no box");
  return box;
};

/** The one scroll region of Heute: the banner, the heading and the list of the further tasks (issue 2702). */
export const tasksRegion = (page: Page): Locator =>
  page.getByRole("region", { name: "Aufgaben und Neuigkeiten" });

/** The anniversaries tile: its name ends in its label, "1 Jubiläum" for one anniversary, "2 Jubiläen" for more (tile.label). */
export const anniversariesTile = (page: Page): Locator =>
  page.getByRole("link", { name: /(Jubiläum|Jubiläen)$/ });

/** The gap between the last row of a page and the tab bar (SG-LIST-02, issue 1879): the app reserves it on top of the bar. */
const BAR_GAP = 16;

/**
 * After a change of the text size the overview settles: the tile loads lazily, and the app writes the reserve of `main`
 * (`--bar-reserve`, the bottom padding that the frame's height derives from) from a ResizeObserver on the bottom bar. Read
 * before that, the frame still reserves the old bar height and its bottom lies under the bar (28 px at 360 px and 200 %,
 * measured for issue 2281). The test waits for that condition, the reserve equals the bar's height plus the gap of 16 px
 * (0.5 px), and assumes no number of frames: a slower runner takes more of them.
 */
export async function settleOverview(page: Page): Promise<void> {
  await expect(anniversariesTile(page)).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate((gap) => {
        const bar = document.querySelector("nav[data-bottom-bar]");
        const main = document.querySelector<HTMLElement>("main");
        const reserve = parseFloat(main?.style.getPropertyValue("--bar-reserve") ?? "");
        return (
          bar !== null &&
          Number.isFinite(reserve) &&
          Math.abs(reserve - bar.getBoundingClientRect().height - gap) <= 0.5
        );
      }, BAR_GAP),
    )
    .toBe(true);
}
