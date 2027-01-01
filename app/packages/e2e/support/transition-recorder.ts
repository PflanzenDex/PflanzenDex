import type { Page } from "@playwright/test";

// US-QS-14 and US-QS-33: the view transitions the browser was asked to start, read by the route-transition specs.

/**
 * Records the marker of the root (`data-route-transition`) at every call of `document.startViewTransition`, and the page heading
 * on screen when the browser asks for the new view: that is what the picture of the old page shows.
 */
export async function recordTransitions(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    const left: string[] = [];
    const scope = window as unknown as {
      seenTransitions: string[];
      leftHeadings: string[];
      transitionsRecorded: boolean;
    };
    scope.seenTransitions = seen;
    scope.leftHeadings = left;
    const doc = document as unknown as {
      startViewTransition?: (update?: () => unknown) => unknown;
    };
    const original = doc.startViewTransition?.bind(document);
    if (!original) return;
    scope.transitionsRecorded = true;
    doc.startViewTransition = (update) => {
      seen.push(document.documentElement.dataset["routeTransition"] ?? "");
      return original(() => {
        left.push(document.querySelector("h1")?.textContent ?? "");
        return update?.();
      });
    };
  });
}

export const seen = (page: Page) =>
  page.evaluate(() => (window as unknown as { seenTransitions: string[] }).seenTransitions);
export const leftHeadings = (page: Page) =>
  page.evaluate(() => (window as unknown as { leftHeadings: string[] }).leftHeadings);
export const heading = (page: Page) =>
  page.evaluate(() => document.querySelector("h1")?.textContent ?? "");
export const forget = (page: Page) =>
  page.evaluate(() => {
    const scope = window as unknown as { seenTransitions: string[]; leftHeadings: string[] };
    scope.seenTransitions.length = 0;
    scope.leftHeadings.length = 0;
  });
