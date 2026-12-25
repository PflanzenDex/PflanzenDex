import type { Locator, Page } from "@playwright/test";
import { brokenWords } from "../../../support/display/display";
import { expect } from "../../../support/fixtures";

// Checks of the bottom bar's labels (US-QS-32, SG-NAV-01, SG-NAV-07), shared by bottom-bar-labels.spec.ts.

/** The five tabs of the bar, in their order (SG-NAV-01). */
export const TABS = ["Heute", "Sammlung", "Entdecken", "Freunde", "Konto"];

/** The visible words of the bar's slots; a locked destination's screen-reader span is not among them. */
export const VISIBLE = "nav[data-bottom-bar] span.block:visible";

/**
 * The font size, the lines and the fit of a visible label in its slot (SG-NAV-07). `cut` is how far the natural width of the text
 * (a Range over its contents, in fractions of a pixel) is beyond the box that shows it: above 0 the browser draws the ellipsis.
 * `scrollWidth` alone does not tell: it is a whole number, and a text 0.4 px too wide has the same one as its box.
 */
async function metricsOf(label: Locator) {
  return label.evaluate((el) => {
    const slot = el.closest("nav[data-bottom-bar] > *") ?? el;
    const word = el.getBoundingClientRect();
    const box = slot.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    return {
      font: parseFloat(getComputedStyle(el).fontSize),
      lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size,
      overflow: el.scrollWidth - el.clientWidth,
      outside: word.left < box.left - 1 || word.right > box.right + 1,
      cut: range.getBoundingClientRect().width - word.width,
    };
  });
}

/** One visible label: whole words, inside its slot, at most `maxLines` lines and never below 12 px (SG-NAV-07). */
export async function expectWholeLabel(
  label: Locator,
  where: string,
  maxLines: number,
): Promise<void> {
  expect(await brokenWords(label), where).toEqual([]);
  const m = await metricsOf(label);
  expect(m.overflow, `${where}: sideways overflow`).toBeLessThanOrEqual(1);
  expect(m.outside, `${where}: box outside its slot`).toBe(false);
  expect(m.lines, `${where}: lines`).toBeLessThanOrEqual(maxLines);
  expect(m.font, `${where}: font size (12 px floor)`).toBeGreaterThanOrEqual(11.99);
  // The ellipsis is the last resort: none of the five labels shows it where the width allows (a layout unit is 1/64 px).
  expect(m.cut, `${where}: text wider than its box, so an ellipsis is drawn`).toBeLessThanOrEqual(
    0.02,
  );
}

/** Every visible label of the bar at each phone width, at one text size (SG-NAV-07, issue 2245). */
export async function expectWidths(page: Page, labels: Locator, percent: number): Promise<void> {
  for (const width of [360, 393, 412, 430]) {
    await page.setViewportSize({ width, height: 800 });
    const count = await labels.count();
    for (let i = 0; i < count; i++) {
      const label = labels.nth(i);
      await expectWholeLabel(
        label,
        `${(await label.textContent()) ?? "?"} at ${width} px and ${percent} % text`,
        2,
      );
    }
  }
}

/** The root font size doubles, as the browser's text setting does: the bar measures its text size in rem. */
export async function setText(page: Page, percent: number): Promise<void> {
  await page.addStyleTag({ content: `html { font-size: ${percent}% !important; }` });
}

/** Selects each tab in turn, so its label has the semibold look, and checks the five labels of the bar for a cut (SG-NAV-07). */
export async function expectNoCutOnEveryTab(page: Page, where: string): Promise<void> {
  const bar = page.getByRole("navigation", { name: "Navigation unten" });
  for (const tab of TABS) {
    const link = bar.getByRole("link", { name: tab });
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
    await page.evaluate(() => document.fonts.ready);
    const labels = page.locator(VISIBLE);
    expect(await labels.allTextContents()).toEqual(TABS);
    for (let i = 0; i < TABS.length; i++)
      await expectWholeLabel(labels.nth(i), `${TABS[i] ?? "?"} with ${tab} selected, ${where}`, 2);
  }
}
