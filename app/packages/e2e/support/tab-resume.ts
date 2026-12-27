import type { Page } from "@playwright/test";
import { createLocation, expect, openPlant, proposeSpecies, signIn, uniqueLatin } from "./fixtures";
import { createPlant } from "./new-plant";
import { addressOf, expectAddress, isSplit } from "./species-page";

// The helpers of tests/tab-resume.spec.ts (US-QS-32, SG-NAV-02, SG-NAV-05): the window is the one scroll view, and a new account
// has the data of one plant. Kept here, because the spec file holds its tests under the line limit of the lint.

export const scrollTop = (page: Page): Promise<number> =>
  page.evaluate(() => Math.round(window.scrollY));

/** Waits until the view has its data and keeps its height: a view that still grows moves the place by itself. */
export async function settled(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  await expect
    .poll(async () => {
      const before = await height();
      await page.waitForTimeout(500);
      return (await height()) - before;
    })
    .toBe(0);
}

/** Scrolls the settled page down by hand and returns where it stands. */
export async function scrollDown(page: Page, by: number): Promise<number> {
  await settled(page);
  await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), by);
  await page.waitForTimeout(500);
  const at = await scrollTop(page);
  expect(at).toBeGreaterThan(0);
  return at;
}

/** The position of the entry in the history of the page load, and the number of entries. */
const entry = (page: Page): Promise<{ idx: number; length: number }> =>
  page.evaluate(() => ({
    idx: (window.history.state as { idx: number }).idx,
    length: window.history.length,
  }));

/** A reading on the plant page, from "Messen": the row "Wachstum und Kurve" of the tab "Verlauf" needs one (US-QS-32). */
export async function measure(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Messen: / }).click();
  await expect(page.getByRole("dialog", { name: "Messen" })).toBeVisible();
  const form = page.getByRole("form", { name: "Messung erfassen" });
  await form.getByLabel(/^Messwert/).fill("12,5");
  await form.getByLabel("Qualität").selectOption("etiolated");
  await page.getByRole("button", { name: "Messung sichern" }).click();
  // A saved measurement closes "Messen" and the plant's page lies below it (US-QS-32, SG-SHEET-01).
  await expect(page.getByRole("dialog", { name: "Messen" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Überblick", selected: true })).toBeVisible();
}

/** The address of the plants of "Sammlung", the start of the tab. */
export const PLANTS = "/collection?view=plants";

export const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true }).first();

/** The tabs of the plant page: shown, the page of the plant is open. */
const onPlant = (page: Page) => page.getByRole("tab", { name: "Überblick", selected: true });

export async function heute(page: Page): Promise<void> {
  await link(page, "Heute").click();
  await expectAddress(page, "/today");
}

/** An account with one plant, on a fresh page load at "Heute": nothing is remembered yet. Returns the plant's species. */
export async function withAPlant(
  page: Page,
  account: Parameters<typeof signIn>[1],
): Promise<string> {
  const latin = uniqueLatin("Resumia");
  await signIn(page, account);
  await createLocation(page, "Fensterbank");
  await proposeSpecies(page, latin);
  await createPlant(page, { location: "Fensterbank" });
  // From 1024 px the plant page stands beside its list and keeps the window.
  if (!isSplit(page)) await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/today");
  await page.addStyleTag({ content: "main { min-height: 150vh; }" });
  await settled(page);
  return latin;
}

/** "Sammlung" with the plants in the list: the second tap goes to the start of the open tab. */
export async function openList(page: Page): Promise<void> {
  await link(page, "Sammlung").click();
  await expect(page).toHaveURL(/\/collection/);
  // The tab is the open one only once its page is there; the address is there before that on a slow machine.
  await expect(page.getByRole("grid", { name: "Pflanzen" })).toBeVisible();
  await link(page, "Sammlung").click();
  await expectAddress(page, PLANTS);
  await settled(page);
}

/** The page of the plant comes back where it was, the focus stays on the tab, and a second round trip adds no entry. */
export async function comesBack(page: Page, latin: string): Promise<void> {
  await openPlant(page, latin);
  const plant = addressOf(page);
  const place = isSplit(page) ? 0 : await scrollDown(page, 60);

  await heute(page);
  await link(page, "Sammlung").click();
  await expectAddress(page, plant);
  await expect(onPlant(page)).toBeVisible();
  if (place > 0) await expect.poll(() => scrollTop(page)).toBe(place);
  await expect(link(page, "Sammlung")).toBeFocused();

  const first = await entry(page);
  await heute(page);
  await link(page, "Sammlung").click();
  await expectAddress(page, plant);
  await expect.poll(() => entry(page)).toEqual(first);
}

/** System Back and the chevron lead from the brought-back page to its list and on to "Heute". */
export async function leadsBack(page: Page, latin: string): Promise<void> {
  await page.goBack();
  await expectAddress(page, PLANTS);
  await page.goBack();
  await expectAddress(page, "/today");
  // The page that was closed with Back stays closed.
  await link(page, "Sammlung").click();
  await expectAddress(page, PLANTS);

  await openPlant(page, latin);
  await heute(page);
  await link(page, "Sammlung").click();
  await expect(onPlant(page)).toBeVisible();
  await page.getByRole("button", { name: "Zurück zur Sammlung", exact: true }).click();
  await expectAddress(page, PLANTS);
  await page.goBack();
  await expectAddress(page, "/today");
}

/** A tap on the open tab goes to its list; from then on the tab returns to the list. */
export async function openTabLeadsToTheList(page: Page, latin: string): Promise<void> {
  await link(page, "Sammlung").click();
  await openPlant(page, latin);
  await heute(page);
  await link(page, "Sammlung").click();
  await expect(onPlant(page)).toBeVisible();
  await link(page, "Sammlung").click();
  await expectAddress(page, PLANTS);
  await heute(page);
  await link(page, "Sammlung").click();
  await expectAddress(page, PLANTS);
  await expect(onPlant(page)).toBeHidden();
}
