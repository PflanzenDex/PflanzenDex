import { settle } from "../../../display/one-screen/fit";
import { boolCheck, focusCheck } from "../../check";
import { addressOf, focusOf } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";

// q-260 (issue 3041): the catalog grid of "Entdecken" is one tab stop. Tab enters it on one cell and a second Tab leaves it;
// Shift+Tab returns. The arrow keys move the focus (ArrowRight by one cell, ArrowDown by a row, Home to the first cell, End to the
// last), and Enter opens the cell's species.

// The catalog rows are buttons (ObjectRow with onClick), so the cell is any control the grid marks as a tab stop.
const CELL = '[role="grid"] [data-grid-tab]';
const SHORT_MS = 10_000;
const LONG_MS = 20_000;
const TAB_TRIES = 12;

type Page = FlowContext["page"];

/** The index of the focused cell in the grid; -1 when the focus is not on a cell. */
function focusedIndex(page: Page): Promise<number> {
  return page.evaluate((selector) => {
    const cells = Array.from(document.querySelectorAll(selector));
    return cells.indexOf(document.activeElement as HTMLElement);
  }, CELL);
}

export default defineFlow({
  name: "catalog-grid-keyboard",
  title:
    "Entdecken-Raster per Tastatur: Tab, Pfeiltasten, Pos1, Ende und Enter öffnen die Art (q-260, issue 3041)",
  screen: "discover-view-catalog",
  run: async (ctx) => {
    const { page, check, shot } = ctx;
    await settle(page);

    await page.getByRole("searchbox").first().focus({ timeout: SHORT_MS });
    let entered = -1;
    for (let i = 0; i < TAB_TRIES && entered < 0; i++) {
      await page.keyboard.press("Tab");
      entered = await focusedIndex(page);
    }
    check(
      boolCheck(
        "grid: Tab enters the grid on one cell",
        entered >= 0,
        entered >= 0 ? `cell ${entered}` : "no cell took the focus",
      ),
    );
    if (entered < 0) return;

    await page.keyboard.press("Tab");
    const left = await focusedIndex(page);
    check(boolCheck("grid: one more Tab leaves the grid", left < 0, `index ${left}`));
    await page.keyboard.press("Shift+Tab");
    const back = await focusedIndex(page);
    check(boolCheck("grid: Shift+Tab returns to a cell", back >= 0, `cell ${back}`));

    // A catalog row holds one control: ArrowRight stays in its row, and ArrowDown moves to the next row (the grid model).
    const start = await focusedIndex(page);
    await page.keyboard.press("ArrowRight");
    const right = await focusedIndex(page);
    check(
      boolCheck(
        "keys: ArrowRight stays in a row with one control",
        right === start,
        `${start} → ${right}`,
      ),
    );

    await page.keyboard.press("ArrowDown");
    const down = await focusedIndex(page);
    check(boolCheck("keys: ArrowDown moves down a row", down === right + 1, `${right} → ${down}`));

    await page.keyboard.press("Home");
    const home = await focusedIndex(page);
    check(boolCheck("keys: Home moves to the first cell", home === 0, `cell ${home}`));

    // End goes to the first control of the last row the list has loaded (the list may load more after the key). Each row
    // holds one cell, so the last loaded cell is the last loaded row; the cells are counted before the key.
    const cells = await page.locator(CELL).count();
    await page.keyboard.press("End");
    const last = await focusedIndex(page);
    check(
      boolCheck(
        "keys: End moves to the last loaded row",
        last === cells - 1,
        `${last} of ${cells - 1}`,
      ),
    );
    check(focusCheck(await focusOf(page)));
    await shot("grid-end");

    await page.keyboard.press("Enter");
    const opened = await page.waitForURL(/\/discover\/species\//, { timeout: LONG_MS }).then(
      () => true,
      () => false,
    );
    check(boolCheck("open: Enter opens the cell's species", opened, await addressOf(page)));
  },
});
