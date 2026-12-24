import type { Page } from "@playwright/test";
import { expect } from "./fixtures";
import { openTabStart } from "./tabs";

// Helpers of the specs of the species page (US-QS-32, SG-NAV-04, SG-NAV-05, SG-NAV-08, DS-59): the address, the page and its way
// back as the keeper sees them, from 1024 px (the project "desktop") beside its list and below it as a page of its own.

/** The address of the page now: path and query, without the origin. */
export function addressOf(page: Page): string {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}`;
}

/** The page is at `address` (path and query). The address changes in a transition, so the check waits for it. */
export async function expectAddress(page: Page, address: string): Promise<void> {
  await expect.poll(() => addressOf(page)).toBe(address);
}

/** The search of the catalog finds the species by its Latin name; the hit opens its page (the catalog address stays below it). */
export async function openFromEntdecken(page: Page, latin: string): Promise<void> {
  await openTabStart(page, "Entdecken");
  await page.getByRole("button", { name: "Katalog" }).click();
  await page.getByLabel("Lateinischer oder deutscher Name").fill(latin);
  // The search text reaches the address after its pause (replace); the page is pushed above that entry.
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe(latin);
  await page.getByRole("button", { name: latin }).click();
  await expect(page).toHaveURL(/\/discover\/species\//);
}

/** From 1024 px the page is beside its list, in the pane of its frame (DS-59); below it is the page of its own. */
export const isSplit = (page: Page): boolean => (page.viewportSize()?.width ?? 0) >= 1024;

/**
 * The species page shows its heading and its chevron, named after the tab. A page of its own has the one h1; in the pane the
 * list's page keeps the h1 and the species is a level-2 heading (SG-NAV-04, DS-59).
 */
export async function expectPage(page: Page, latin: string, chevron: string): Promise<void> {
  await expect(
    page.getByRole("heading", { level: isSplit(page) ? 2 : 1, name: latin }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: chevron })).toBeVisible();
}

/** The selected destination of the bar: the opening tab stays selected on the species page (SG-NAV-08). */
export async function expectTabSelected(page: Page, tab: string): Promise<void> {
  const selected = page
    .getByRole("link", { name: tab, exact: true })
    .and(page.locator("[aria-current='page']"));
  await expect(selected.first()).toBeVisible();
}

/** The path of an address (path and query) without its query: the address of the page keeps the parts of its list in the split (DS-59). */
export function pathOf(address: string): string {
  return new URL(address, "http://app.test").pathname;
}
