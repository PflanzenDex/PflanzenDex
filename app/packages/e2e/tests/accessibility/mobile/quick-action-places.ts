import type { Locator, Page } from "@playwright/test";
import { expect } from "../../../support/fixtures";

// Where the quick actions of the plant page stand (US-QS-15, SG-FEED-05, issues 2536, 2535 and 3069), for
// everyday-flows.spec.ts: the result of "Gießen" moves nothing of them, so the spec compares their places before and after the
// press.

/** What the result of "Gießen" moves nothing of: the scroll position and the quick-action buttons (SG-FEED-05, issue 2536). */
export const placesOf = (page: Page) =>
  page.getByRole("group", { name: "Schnellaktionen" }).evaluate((row) => {
    const box = (e: Element) => `${e.textContent}@${JSON.stringify(e.getBoundingClientRect())}`;
    return [window.scrollY, ...[...row.querySelectorAll("button")].map(box)];
  });

/**
 * The places of the quick actions once the page holds still: a read taken while the page still comes in is no place to
 * compare with (issue 2535).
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
 * The quick actions stand at the top of the plant (SG-SHEET-08, owner decision): right under the header of the page, and the
 * tabs 24 px below them (issue 3069). This replaces the rule "a main action lies in the lower half of the window" for them:
 * the top of the page is where a keeper looks for them.
 */
export async function expectQuickActionsAtTop(
  page: Page,
  action: Locator,
  what: string,
): Promise<void> {
  await settledPlaces(page);
  const at = await action.evaluate((el) => {
    const header = document.querySelector("[data-page-header]")?.getBoundingClientRect();
    const tabs = document.querySelector("[role=tablist]")?.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return {
      belowHeader: header ? box.top - header.bottom : null,
      aboveTabs: tabs ? tabs.top - box.bottom : null,
    };
  });
  const below = `${what}: the quick actions stand right under the header`;
  expect(at.belowHeader, below).not.toBeNull();
  expect(at.belowHeader ?? Number.NaN, below).toBeGreaterThanOrEqual(0);
  expect(at.belowHeader ?? Number.NaN, below).toBeLessThan(48);
  expect(at.aboveTabs ?? Number.NaN, `${what}: the tabs stand 24 px below them`).toBeCloseTo(24, 0);
}
