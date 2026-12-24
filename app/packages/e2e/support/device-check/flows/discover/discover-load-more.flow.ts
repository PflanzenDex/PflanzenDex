import { settle } from "../../../display/one-screen/fit";
import { boolCheck } from "../../check";
import { defineFlow, type FlowContext } from "../../flow";

// q-179 (issue 3041): the catalog grid of "Entdecken" adds the next cells when the keeper scrolls to its end (the first page holds
// at most 50), and the chip "Leicht" asks the catalog for difficulty=1 and shows only its rows. Both are read from the grid of the
// page and from the request that the chip sends.

// The catalog rows are buttons (ObjectRow with onClick), so the cell is any control the grid marks as a tab stop.
const CELL = '[role="grid"] [data-grid-tab]';
const SHORT_MS = 10_000;
const LONG_MS = 20_000;
const FIRST_PAGE = 50;
const SCROLL_TRIES = 6;

type Page = FlowContext["page"];

/** Scrolls to the end of the page and waits a moment for more cells than `before`; returns the count the grid holds then. */
async function scrollForMore(page: Page, before: number): Promise<number> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page
    .waitForFunction(
      (n) => document.querySelectorAll('[role="grid"] [data-grid-tab]').length > n,
      before,
      {
        timeout: 2_000,
      },
    )
    .catch(() => undefined);
  return page.locator(CELL).count();
}

export default defineFlow({
  name: "discover-load-more",
  title:
    'Entdecken: das Ende der Liste lädt weitere Zellen, und "Leicht" zeigt nur die leichten Arten (q-179, issue 3041)',
  screen: "discover-view-catalog",
  run: async (ctx) => {
    const { page, check, shot } = ctx;
    await settle(page);

    const first = await page.locator(CELL).count();
    check(
      boolCheck(
        "grid: the first page holds cells, at most 50",
        first > 0 && first <= FIRST_PAGE,
        `${first} cells`,
      ),
    );
    let grown = first;
    for (let i = 0; i < SCROLL_TRIES && grown <= first; i++) {
      grown = await scrollForMore(page, grown);
    }
    check(
      boolCheck(
        "load more: scrolling to the end adds the next cells",
        grown > first,
        `${first} → ${grown} cells`,
      ),
    );
    await shot("grid-loaded");

    const asked = page
      .waitForRequest((r) => r.url().includes("/species") && r.url().includes("difficulty=1"), {
        timeout: LONG_MS,
      })
      .then(
        () => true,
        () => false,
      );
    await page
      .getByRole("button", { name: "Leicht", exact: true })
      .or(page.getByRole("link", { name: "Leicht", exact: true }))
      .first()
      .click({ timeout: SHORT_MS });
    check(
      boolCheck('filter: "Leicht" asks the catalog for difficulty=1', await asked, "request sent"),
    );

    await page
      .waitForFunction(
        (n) => document.querySelectorAll('[role="grid"] [data-grid-tab]').length < n,
        grown,
        {
          timeout: LONG_MS,
        },
      )
      .catch(() => undefined);
    const rows = await page.locator(CELL).count();
    check(
      boolCheck(
        'filter: "Leicht" shows fewer cells than the grid had',
        rows > 0 && rows < grown,
        `${grown} → ${rows} cells`,
      ),
    );
    await shot("leicht");
  },
});
