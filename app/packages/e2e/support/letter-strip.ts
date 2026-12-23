import type { Locator, Page } from "@playwright/test";
import { expect } from "./fixtures";

/**
 * The strip stands between the top bar and the bottom bar, as high as what shows of the list there, or as the list itself when
 * that is shorter (owner decision 2026-12-23, issue 3176). The strip follows a scroll in the next frame, hence the poll.
 */
export async function expectStripInView(page: Page, list: Locator, strip: Locator, where: string) {
  await expect
    .poll(
      async () => {
        const [box, listBox, header, bar, clearance] = await Promise.all([
          strip.boundingBox(),
          list.boundingBox(),
          page.getByRole("banner").boundingBox(),
          page.getByRole("navigation", { name: "Navigation unten" }).boundingBox(),
          // What the bars take of the window: the scroll padding the shell writes on the page.
          page.evaluate(() => {
            const html = getComputedStyle(document.documentElement);
            return {
              top: parseFloat(html.scrollPaddingTop) || 0,
              bottom: window.innerHeight - (parseFloat(html.scrollPaddingBottom) || 0),
            };
          }),
        ]);
        if (!box || !listBox || !header || !bar) return "no box";
        const shows =
          Math.min(listBox.y + listBox.height, clearance.bottom) -
          Math.max(listBox.y, clearance.top);
        return {
          belowTopBar: box.y >= header.y + header.height - 0.5,
          aboveBottomBar: box.y + box.height <= bar.y + 0.5,
          asHighAsWhatShows: Math.abs(box.height - Math.min(shows, listBox.height)) <= 2,
        };
      },
      { message: `the strip ${where}` },
    )
    .toEqual({ belowTopBar: true, aboveBottomBar: true, asHighAsWhatShows: true });
}
