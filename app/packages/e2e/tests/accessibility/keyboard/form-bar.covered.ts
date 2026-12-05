import type { Page } from "@playwright/test";
import { expect } from "../../../support/fixtures";
import { barOf, expectBarUsable } from "./form-bar.checks";

// "No fixed or sticky part lies on a control of the form" (US-QS-32, SG-SHEET-04, issue 1941), for form-bar.spec.ts: the top bar
// of a sheet, a dialog and a pane, which stands above the scroll region and never floats over a control.

/**
 * Every control of the form, one after the other: scrolled into the middle of its scroll area, the browser must hit the
 * control itself at its centre and at its corners, or a part that does not lie on it (its own parent). A fixed or sticky
 * part that lies on a control (#1941: the sticky save covered "Mehr Angaben") fails here and is named. The controls of the
 * bar are the bar's own, and the corners of a rounded control may hit what surrounds it. A control in a closed "Mehr Angaben"
 * (`details` without `open`) is not drawn, although the browser still reports a box for it: it is no control to cover.
 */
export async function expectNoControlCovered(page: Page, what: string): Promise<void> {
  const covered = await page.evaluate(() => {
    const SELECTOR = "input:not([type='hidden']), select, textarea, summary, button";
    /** The nearest fixed or sticky part around `el` that does not hold `control`; `null` when there is none. */
    const floatingAbove = (el: Element, control: Element): Element | null => {
      for (let node: Element | null = el; node; node = node.parentElement) {
        const position = getComputedStyle(node).position;
        if ((position === "fixed" || position === "sticky") && !node.contains(control)) return node;
      }
      return null;
    };
    const shown = (control: Element): boolean => {
      if (control.closest("[data-top-bar], [aria-hidden='true']")) return false;
      const closed = control.closest("details:not([open])");
      if (closed && !(control.tagName === "SUMMARY" && control.parentElement === closed))
        return false;
      const style = getComputedStyle(control);
      const box = control.getBoundingClientRect();
      return (
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        box.width >= 8 &&
        box.height >= 8
      );
    };
    const pointsOf = (r: DOMRect): (readonly [number, number])[] => [
      [r.left + r.width / 2, r.top + r.height / 2],
      [r.left + 3, r.top + 3],
      [r.right - 3, r.top + 3],
      [r.left + 3, r.bottom - 3],
      [r.right - 3, r.bottom - 3],
    ];
    const inWindow = ([x, y]: readonly [number, number]): boolean =>
      x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight;
    const coverOf = (control: HTMLElement): string | null => {
      control.scrollIntoView({ block: "center", inline: "nearest" });
      for (const [x, y] of pointsOf(control.getBoundingClientRect()).filter(inWindow)) {
        const hit = document.elementFromPoint(x, y);
        const cover = hit && !control.contains(hit) ? floatingAbove(hit, control) : null;
        if (hit && cover)
          return `${cover.tagName.toLowerCase()}.${(cover.getAttribute("class") ?? "").split(" ").slice(0, 3).join(".")}`;
      }
      return null;
    };
    const root = document.querySelector("[role='dialog'], main") ?? document.body;
    const found: string[] = [];
    for (const control of Array.from(root.querySelectorAll<HTMLElement>(SELECTOR))) {
      if (!shown(control)) continue;
      const cover = coverOf(control);
      const label = (control.textContent || control.getAttribute("aria-label") || control.tagName)
        .trim()
        .slice(0, 30);
      if (cover) found.push(`"${label}" is covered by ${cover}`);
    }
    return found;
  });
  expect(covered, `${what}: a control lies under a fixed or sticky part`).toEqual([]);
}

/**
 * The pair of a sheet, a dialog and a pane is the top bar of the layer (US-QS-32, SG-SHEET-04, DS-66): one pair is in the page, in
 * `[data-top-bar]`, outside the scroll region and above it in the picture, inside the window and usable; and it holds its place
 * when the region scrolls to its end, so the confirming action is always in view. There is no bar under the region.
 */
export async function expectBarOnTop(page: Page, what: string): Promise<void> {
  await expect(page.locator("[data-form-bar]"), `${what}: one pair is in the page`).toHaveCount(2);
  await expectBarUsable(page, what);
  const box = () =>
    barOf(page).bar.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
    });
  const before = await box();
  const placed = await barOf(page).bar.evaluate((el) => {
    const layer = el.closest("[role='dialog'], [data-layer-pane]");
    const region = layer?.querySelector("[data-scroll-region]") ?? null;
    return {
      outsideRegion: region !== null && !region.contains(el),
      aboveRegion:
        region !== null &&
        el.getBoundingClientRect().bottom <= region.getBoundingClientRect().top + 1,
      noFooter: layer?.querySelector("[data-layer-bar]") === null,
    };
  });
  expect(placed.outsideRegion, `${what}: the pair is no part of the scroll region`).toBe(true);
  expect(placed.aboveRegion, `${what}: the pair lies above the scroll region`).toBe(true);
  expect(placed.noFooter, `${what}: no bar is pinned under the content`).toBe(true);
  // The region scrolls to its end: the bar stays where it is and stays usable.
  await page
    .locator("[role='dialog'] [data-scroll-region], [data-layer-pane] [data-scroll-region]")
    .first()
    .evaluate((region) => {
      region.scrollTop = region.scrollHeight;
    });
  expect(await box(), `${what}: the bar holds its place while the content scrolls`).toEqual(before);
  await expectBarUsable(page, `${what}, scrolled`);
}

/** The page does not scroll sideways (WCAG 1.4.10): the bar at 200 % text wraps instead of pushing the row out. */
export async function expectNoSidewaysScroll(page: Page, what: string): Promise<void> {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    width: document.documentElement.clientWidth,
  }));
  expect(widths.scroll, `${what}: the page scrolls sideways`).toBeLessThanOrEqual(widths.width);
}
