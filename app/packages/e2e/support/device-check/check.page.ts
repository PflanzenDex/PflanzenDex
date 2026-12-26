import type { Locator, Page } from "@playwright/test";
import { layoutProblems } from "../display/display";
import { sizeFound } from "../display/one-screen/judge.size";
import type { Size } from "../display/one-screen/judge";
import { sizesOf } from "../display/one-screen/fit.sizes";
import {
  barCheck,
  boolCheck,
  floorCheck,
  overflowCheck,
  textCheck,
  type Boxes,
  type Check,
} from "./check";

// The browser side of the reusable checks (US-DEV-01, issue 2504): reads what a check judges, from the page the cell shows. The
// judgement is in check.ts. Every function here reads only; none clicks or writes.

/** The boxes of named controls: the first shown match of each locator, or null when it is not shown. */
export async function boxesOf(named: Record<string, Locator>): Promise<Boxes> {
  const out: Boxes = {};
  for (const [name, locator] of Object.entries(named)) {
    const first = locator.first();
    const visible = (await first.count()) > 0 && (await first.isVisible().catch(() => false));
    const box = visible ? await first.boundingBox() : null;
    out[name] = box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null;
  }
  return out;
}

/** The focused element after an action: its tag and name, `BODY` when the focus fell to the body, or null when nothing has it. */
export function focusOf(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return null;
    if (el === document.body) return "BODY";
    const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${text ? ` "${text}"` : ""}`;
  });
}

/** The text of every live region that holds text (the polite and the assertive one of the page, and the announcer). */
export function liveTextsOf(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll("[aria-live]"))
      .map((el) => (el.textContent ?? "").trim().replace(/\s+/g, " "))
      .filter((t) => t !== ""),
  );
}

/** How many toasts are on screen: the children of the live regions of the fixed toast viewport. */
export function toastCountOf(page: Page): Promise<number> {
  return page.evaluate(() => document.querySelectorAll(".fixed [aria-live] > *").length);
}

/** The height of the page in CSS pixels (the document, not a region). */
export function pageHeightOf(page: Page): Promise<number> {
  return page.evaluate(() => (document.scrollingElement ?? document.documentElement).scrollHeight);
}

/**
 * The height of the content that holds an element, in CSS pixels: the scroll height of its nearest ancestor that scrolls by its own
 * style (the body of a sheet), or of the document when none does. A layer lies over a page that may change under it (a note that a
 * save adds to the card behind the sheet), so what a keeper sees move in a layer is the content of that layer, not the page.
 */
export function contentHeightOf(inside: Locator): Promise<number> {
  return inside.first().evaluate((element) => {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const { overflowY } = getComputedStyle(parent);
      if (overflowY === "auto" || overflowY === "scroll") return parent.scrollHeight;
    }
    return (document.scrollingElement ?? document.documentElement).scrollHeight;
  });
}

/** The root font size in px, read from the page: 16 at 100 %, 32 at 200 % (the text size of the cell). */
export function rootFontOf(page: Page): Promise<number> {
  return page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
}

/** The address the page shows: its path and its search, as the address bar has them (a step that lands elsewhere is judged on it). */
export function addressOf(page: Page): Promise<string> {
  return page.evaluate(() => `${location.pathname}${location.search}`);
}

/**
 * Whether the locator is shown within `ms`. A target that never shows answers false, so the check that names it fails; the flow
 * does not throw, and the cell still records what it saw (issue 2937).
 */
export function shownWithin(locator: Locator, ms: number): Promise<boolean> {
  return locator
    .first()
    .waitFor({ state: "visible", timeout: ms })
    .then(
      () => true,
      () => false,
    );
}

/** The yes-or-no check that a target is shown within `ms`: a target that never shows fails by its name, and the flow goes on. */
export async function shownCheck(name: string, locator: Locator, ms: number): Promise<Check> {
  const ok = await shownWithin(locator, ms);
  return boolCheck(name, ok, ok ? "shown" : "not shown");
}

/** Waits up to `ms` for the address bar to show `address` (path and search); false when it does not, and the check judges what it shows. */
export function addressReached(page: Page, address: string, ms: number): Promise<boolean> {
  return page
    .waitForFunction((want) => `${location.pathname}${location.search}` === want, address, {
      timeout: ms,
    })
    .then(
      () => true,
      () => false,
    );
}

/** Waits up to `ms` for the address bar to show `pathname` (the path alone, whatever its search); false when it does not. */
export function pathReached(page: Page, pathname: string, ms: number): Promise<boolean> {
  return page
    .waitForFunction((want) => location.pathname === want, pathname, { timeout: ms })
    .then(
      () => true,
      () => false,
    );
}

/** The window the page shows: its width and height in CSS pixels. */
export function windowOf(page: Page): Promise<{ width: number; height: number }> {
  return page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
}

/** The height of the top bar in CSS pixels; `null` when no bar is shown (from `lg` the bar is hidden and the sidebar stands instead). */
export function barHeightOf(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    const bar = document.querySelector("[data-global-header]");
    const box = bar?.getBoundingClientRect();
    return box && box.height > 0 ? box.height : null;
  });
}

/**
 * The screen-level default check of every cell (US-DEV-01): horizontal overflow, the size floors of judge.size.ts, the height of
 * the top bar (issue 3067) and the text size of the cell. A picture, row or name below its floor fails even when nothing overflows (#2383, #2315).
 */
export async function screenChecksOf(
  page: Page,
  size: Size,
  text: "100" | "200",
): Promise<Check[]> {
  const problems = await layoutProblems(page, { skipScrollX: true });
  const sized = await sizesOf(page);
  const found = sizeFound(sized, size);
  return [
    overflowCheck(problems),
    floorCheck(found),
    barCheck(await barHeightOf(page), text),
    textCheck(await rootFontOf(page), text),
  ];
}

/** A screenshot of the window into `path` (the first screen of the cell, as the user sees it). */
export async function shotOf(page: Page, path: string): Promise<void> {
  await page.screenshot({ path, animations: "disabled" });
}
