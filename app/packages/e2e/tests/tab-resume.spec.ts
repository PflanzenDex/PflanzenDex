import type { Page } from "@playwright/test";
import {
  createLocation,
  expect,
  openPlant,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../support/fixtures";
import { createPlant } from "../support/new-plant";
import { addressOf, expectAddress, isSplit } from "../support/species-page";

// SG-NAV-02 (issue 3216): a tab keeps its state: coming back to it shows the same page, mode and scroll position. Real
// browser: the window is the one scroll view (SG-LIST-02), and the history entries are the browser's own (SG-NAV-05). A new
// account has little data, so the test makes every page taller than the window by a style of its own: what counts is the
// place, not the content. The window stays at least 30 rem high: below that the bottom bar is in the flow and no tab can be
// tapped without scrolling.

const scrollTop = (page: Page): Promise<number> => page.evaluate(() => Math.round(window.scrollY));

/** Waits until the view has its data and keeps its height: a view that still grows moves the place by itself. */
async function settled(page: Page): Promise<void> {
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
async function scrollDown(page: Page, by: number): Promise<number> {
  await settled(page);
  await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), by);
  await page.waitForTimeout(500);
  const at = await scrollTop(page);
  expect(at).toBeGreaterThan(0);
  return at;
}

test.describe("US-QS-32 · SG-NAV-02 a tab that is chosen again shows what it was left with", () => {
  test("US-QS-32 · SG-NAV-02 Sammlung scrolled, Heute, Sammlung: mode and place are back, and the other way round; the open tab goes to its start and top", async ({
    page,
    account,
  }) => {
    test.setTimeout(120_000);
    await signIn(page, account);
    await page.setViewportSize({ width: 360, height: 640 });
    await page.addStyleTag({ content: "main { min-height: 150vh; }" });
    const tab = (name: string) => page.getByRole("link", { name, exact: true }).first().click();
    await settled(page);
    await tab("Sammlung");
    await expectAddress(page, "/collection");
    await page.getByRole("button", { name: "Arten" }).click();
    await expectAddress(page, "/collection?view=species");
    const sammlung = await scrollDown(page, 100);

    await tab("Heute");
    await expectAddress(page, "/today");
    const heute = await scrollDown(page, 40);

    await tab("Sammlung");
    await expectAddress(page, "/collection?view=species");
    await expect.poll(() => scrollTop(page)).toBe(sammlung);

    await tab("Heute");
    await expectAddress(page, "/today");
    await expect.poll(() => scrollTop(page)).toBe(heute);

    // The open tab does not resume: it goes to the start of the tab, and a second tap scrolls to the top (SG-NAV-03).
    await tab("Sammlung");
    await expectAddress(page, "/collection?view=species");
    await expect.poll(() => scrollTop(page)).toBe(sammlung); // the page has arrived, so the tab counts as open
    await tab("Sammlung");
    await expectAddress(page, "/collection?view=plants");
    await scrollDown(page, 100);
    await tab("Sammlung");
    await expect.poll(() => scrollTop(page)).toBe(0);
  });
});

/** The position of the entry in the history of the page load, and the number of entries. */
const entry = (page: Page): Promise<{ idx: number; length: number }> =>
  page.evaluate(() => ({
    idx: (window.history.state as { idx: number }).idx,
    length: window.history.length,
  }));

/** The address of the plants of "Sammlung", the start of the tab. */
const PLANTS = "/collection?view=plants";

const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true }).first();

/** The tabs of the plant page: shown, the page of the plant is open. */
const onPlant = (page: Page) => page.getByRole("tab", { name: "Überblick", selected: true });

async function heute(page: Page): Promise<void> {
  await link(page, "Heute").click();
  await expectAddress(page, "/today");
}

/** An account with one plant, on a fresh page load at "Heute": nothing is remembered yet. Returns the plant's species. */
async function withAPlant(page: Page, account: Parameters<typeof signIn>[1]): Promise<string> {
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
async function openList(page: Page): Promise<void> {
  await link(page, "Sammlung").click();
  await expect(page).toHaveURL(/\/collection/);
  await link(page, "Sammlung").click();
  await expectAddress(page, PLANTS);
  await settled(page);
}

/** The page of the plant comes back where it was, the focus stays on the tab, and a second round trip adds no entry. */
async function comesBack(page: Page, latin: string): Promise<void> {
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
async function leadsBack(page: Page, latin: string): Promise<void> {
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
async function openTabLeadsToTheList(page: Page, latin: string): Promise<void> {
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

test.describe("US-QS-32 · SG-NAV-02 · SG-NAV-05 the page open above a tab opens again", () => {
  test("US-QS-32 · SG-NAV-02 · SG-NAV-05 a plant page comes back at its place; Back and the chevron lead to the list and on to Heute; the open tab goes to its list", async ({
    page,
    account,
  }) => {
    test.setTimeout(180_000);
    const latin = await withAPlant(page, account);
    await openList(page);
    await comesBack(page, latin);
    await leadsBack(page, latin);
    await openTabLeadsToTheList(page, latin);
  });
});
