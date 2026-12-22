import type { Locator, Page } from "@playwright/test";
import { expect } from "../../../support/fixtures";

// Where the quick actions of the plant layer stand (US-QS-15, SG-FEED-05, issues 2536 and 2535), for everyday-flows.spec.ts: the
// result of "Gießen" moves nothing of them, so the spec compares their places before and after the press.

/** What the result of "Gießen" moves nothing of: the scroll position and the quick-action buttons (SG-FEED-05, issue 2536). */
export const placesOf = (page: Page) =>
  page.getByRole("group", { name: "Schnellaktionen" }).evaluate((row) => {
    const region = row.closest("[data-layer-body]")?.querySelector("[data-scroll-region]");
    const box = (e: Element) => `${e.textContent}@${JSON.stringify(e.getBoundingClientRect())}`;
    return [region?.scrollTop, ...[...row.querySelectorAll("button")].map(box)];
  });

/**
 * The places of the quick actions once the layer has come up and holds still. The layer slides in for about 320 ms from below
 * the window, so a read taken on the way (the row at 728 px, outside a window of 640 px) is no place to compare with (issue 2535).
 */
export async function settledPlaces(page: Page): Promise<unknown[]> {
  const row = page.getByRole("group", { name: "Schnellaktionen" });
  const window = page.viewportSize()?.height ?? 0;
  await expect
    .poll(async () => (await row.boundingBox())?.y ?? Number.POSITIVE_INFINITY, {
      message: "the quick actions come inside the window",
    })
    .toBeLessThan(window);
  let last = "";
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await placesOf(page));
        const same = now === last;
        last = now;
        return same;
      },
      { message: "the quick actions hold their place" },
    )
    .toBe(true);
  return placesOf(page);
}

/**
 * The quick actions stand at the top of the plant (SG-SHEET-08, owner decision): they are the pinned part of the layer, right
 * under its top bar and above the scroll region of its content, at the opening height and at full height. This replaces the rule "a main
 * action lies in the lower half of the window" for them: the layer's own top is where a keeper looks for them.
 */
export async function expectQuickActionsAtTop(
  page: Page,
  action: Locator,
  what: string,
): Promise<void> {
  await settledPlaces(page);
  const at = await action.evaluate((el) => {
    const layer = el.closest("[role=dialog], aside");
    const bar = layer?.querySelector("[data-top-bar]")?.getBoundingClientRect();
    const scroll = layer
      ?.querySelector("[data-layer-body] > [data-scroll-region]")
      ?.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return {
      pinned: el.closest("[data-sheet-pinned]") !== null,
      belowBar: bar ? box.top - bar.bottom : null,
      aboveContent: scroll ? scroll.top - box.bottom : null,
    };
  });
  expect(at.pinned, `${what}: the quick actions are the pinned part of the layer`).toBe(true);
  expect(at.belowBar, `${what}: the quick actions stand right under the top bar`).not.toBeNull();
  expect(at.belowBar ?? Number.NaN).toBeGreaterThanOrEqual(0);
  expect(at.belowBar ?? Number.NaN).toBeLessThan(48);
  expect(
    at.aboveContent ?? Number.NaN,
    `${what}: the content scrolls below them`,
  ).toBeGreaterThanOrEqual(-1);
}
