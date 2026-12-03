import type { Page } from "@playwright/test";
import { axeReport } from "../support/axe";
import {
  createLocation,
  createPlant,
  expect,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../support/fixtures";

// US-QS-32 (SG-NAV-04, SG-NAV-05, SG-NAV-08, SG-NAV-09; Q-46): the species page is a page pushed in the stack of the tab it was
// opened from. Its chevron, the system Back (history.back()) and a reload all land on the same parent, from "Sammlung" and
// from "Entdecken". Real browser, real API: the history entries and `history.state` are the browser's own.

/** The address of the page now: path and query, without the origin. */
function addressOf(page: Page): string {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}`;
}

/** The page is at `address` (path and query). The address changes in a transition, so the check waits for it. */
async function expectAddress(page: Page, address: string): Promise<void> {
  await expect.poll(() => addressOf(page)).toBe(address);
}

/** The search of the catalog finds the species by its Latin name; the hit opens its page (the catalog address stays below it). */
async function openFromEntdecken(page: Page, latin: string): Promise<void> {
  await page.getByRole("link", { name: "Entdecken", exact: true }).click();
  await page.getByRole("button", { name: "Katalog" }).click();
  await page.getByLabel("Lateinischer oder deutscher Name").fill(latin);
  // The search text reaches the address after its pause (replace); the page is pushed above that entry.
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe(latin);
  await page.getByRole("button", { name: latin }).click();
  await expect(page).toHaveURL(/\/discover\/species\//);
}

/** The species page shows its one h1 and its chevron, named after the tab. */
async function expectPage(page: Page, latin: string, chevron: string): Promise<void> {
  await expect(page.getByRole("heading", { level: 1, name: latin })).toBeVisible();
  await expect(page.getByRole("button", { name: chevron })).toBeVisible();
}

/** The selected destination of the bar: the opening tab stays selected on the species page (SG-NAV-08). */
async function expectTabSelected(page: Page, tab: string): Promise<void> {
  const selected = page
    .getByRole("link", { name: tab, exact: true })
    .and(page.locator("[aria-current='page']"));
  await expect(selected.first()).toBeVisible();
}

test.describe("US-QS-32 the chevron of the species page equals system Back, from Entdecken", () => {
  test("US-QS-32 · SG-NAV-05 · Q-46 the chevron, history.back() and a reload land on the catalog the page was opened from", async ({
    page,
    account,
  }, info) => {
    test.setTimeout(120_000);
    const latin = uniqueLatin("Backia");
    await signIn(page, account);
    await proposeSpecies(page, latin);

    // The catalog with its search is the parent; the search text stays in its address (replace), so Back finds it again.
    await openFromEntdecken(page, latin);
    const pageAddress = addressOf(page);
    await expectPage(page, latin, "Zurück zu Entdecken");
    await expectTabSelected(page, "Entdecken");
    await axeReport(page, info, "species-page-discover", { blocking: true });
    await page.getByRole("button", { name: "Zurück zu Entdecken" }).click();
    await expect(page.getByLabel("Lateinischer oder deutscher Name")).toHaveValue(latin);
    const parent = addressOf(page);
    expect(new URL(page.url()).pathname).toBe("/discover");
    expect(new URL(page.url()).searchParams.get("q")).toBe(latin);

    // System Back from the page lands on the same parent.
    await page.getByRole("button", { name: latin }).click();
    await expectAddress(page, pageAddress);
    // Back waits until the page is on screen: a Back in the frame between the push and its view transition would lose to it.
    await expectPage(page, latin, "Zurück zu Entdecken");
    await page.goBack();
    await expectAddress(page, parent);
    await expect(page.getByLabel("Lateinischer oder deutscher Name")).toHaveValue(latin);

    // A reload lands on the same page, and the chevron still goes back to the same parent.
    await page.getByRole("button", { name: latin }).click();
    await expectAddress(page, pageAddress);
    await page.reload();
    await expectPage(page, latin, "Zurück zu Entdecken");
    expect(addressOf(page)).toBe(pageAddress);
    await page.getByRole("button", { name: "Zurück zu Entdecken" }).click();
    await expectAddress(page, parent);
  });

  test("US-QS-32 · SG-NAV-05 a direct link has no entry of the app below it: the chevron replaces the page by the catalog", async ({
    page,
    account,
  }) => {
    test.setTimeout(120_000);
    const latin = uniqueLatin("Directia");
    await signIn(page, account);
    await proposeSpecies(page, latin);
    await openFromEntdecken(page, latin);
    const pageAddress = addressOf(page);
    expect(pageAddress).toMatch(/^\/discover\/species\/[^/?]+$/);

    // A new tab of the same session opened at the address is a direct link: the first entry of its history. (A load of the
    // address in the tab that shows it is a reload, which keeps the entries below it.)
    const direct = await page.context().newPage();
    await direct.goto(pageAddress);
    await expectPage(direct, latin, "Zurück zu Entdecken");
    await direct.getByRole("button", { name: "Zurück zu Entdecken" }).click();
    await expectAddress(direct, "/discover?view=catalog");
    await expect(direct.getByLabel("Lateinischer oder deutscher Name")).toBeVisible();
  });
});

test.describe("US-QS-32 the chevron of the species page equals system Back, from Sammlung", () => {
  test("US-QS-32 · SG-NAV-08 a species opened from Sammlung lives at /collection/species/<id>; chevron, history.back() and a reload land on the same parent", async ({
    page,
    account,
  }, info) => {
    test.setTimeout(150_000);
    const latin = uniqueLatin("Sammlia");
    await signIn(page, account);
    await createLocation(page, "Fensterbank");
    await proposeSpecies(page, latin);
    await createPlant(page, { location: "Fensterbank" });

    // The species mode of the Sammlung: the row opens the layer of the species, and "Zum Artprofil" opens its page.
    const openPage = async () => {
      await page.getByRole("button", { name: "Zum Artprofil" }).click();
      await expect(page).toHaveURL(/\/collection\/species\//);
      // The page is on screen before a Back: one in the frame between the push and its view transition loses to it.
      await expectPage(page, latin, "Zurück zur Sammlung");
    };
    await page.getByRole("link", { name: "Sammlung", exact: true }).click();
    const species = page.getByRole("button", { name: "Arten", exact: true });
    await species.click();
    // The plants stay on screen until the mode has changed: the row of the species is pressed only then.
    await expect(species).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: latin }).first().click();
    const parent = addressOf(page);
    expect(parent).toContain("sheet=");
    await openPage();
    const pageAddress = addressOf(page);
    expect(pageAddress).toMatch(/^\/collection\/species\/[^/?]+$/);
    await expectPage(page, latin, "Zurück zur Sammlung");
    await expectTabSelected(page, "Sammlung");
    await axeReport(page, info, "species-page-collection", { blocking: true });

    // The chevron, system Back and a reload all end at the entry the page was opened from.
    await page.getByRole("button", { name: "Zurück zur Sammlung" }).click();
    await expectAddress(page, parent);
    await openPage();
    await page.goBack();
    await expectAddress(page, parent);
    await openPage();
    await page.reload();
    await expectPage(page, latin, "Zurück zur Sammlung");
    expect(addressOf(page)).toBe(pageAddress);
    await page.getByRole("button", { name: "Zurück zur Sammlung" }).click();
    await expectAddress(page, parent);

    // A direct link goes to the species mode of the Sammlung, by replace: it never leaves the app.
    const direct = await page.context().newPage();
    await direct.goto(pageAddress);
    await expectPage(direct, latin, "Zurück zur Sammlung");
    await direct.getByRole("button", { name: "Zurück zur Sammlung" }).click();
    await expectAddress(direct, "/collection?view=species");
  });

  test("US-QS-32 · SG-NAV-09 a species that is not there shows its empty state with a link to its tab, never the search", async ({
    page,
    account,
  }) => {
    await signIn(page, account);
    await page.goto("/collection/species/00000000-0000-4000-8000-000000000000");
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("Die Art konnte nicht geladen werden");
    await expect(page.getByRole("heading", { name: "Art wählen" })).toHaveCount(0);
    await alert.getByRole("link", { name: "Zurück zur Sammlung" }).click();
    await expectAddress(page, "/collection?view=species");
  });
});

test.describe("US-QS-32 · SG-NAV-09 an address that names no layer says so", () => {
  test("US-QS-32 an unknown ?sheet= shows an empty state with a way to close it; closing replaces the address", async ({
    page,
    account,
  }) => {
    await signIn(page, account);
    await page.goto("/collection?view=plants&sheet=gibt-es-nicht");
    const notice = page.getByRole("status").filter({ hasText: "Diese Ansicht gibt es nicht" });
    await expect(notice).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Sammlung" })).toBeVisible();
    await notice.getByRole("button", { name: "Schließen" }).click();
    await expect(notice).toBeHidden();
    await expectAddress(page, "/collection?view=plants");
  });
});
