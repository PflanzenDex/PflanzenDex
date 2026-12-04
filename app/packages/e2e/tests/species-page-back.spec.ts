import { axeReport } from "../support/axe";
import {
  createLocation,
  expect,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../support/fixtures";
import { cancelNewPlant, createPlant } from "../support/new-plant";
import {
  addressOf,
  expectAddress,
  expectPage,
  expectTabSelected,
  openFromEntdecken,
  pathOf,
} from "../support/species-page";

// US-QS-32 (SG-NAV-04, SG-NAV-05, SG-NAV-08, SG-NAV-09; Q-46): the species page is a page pushed in the stack of the tab it was
// opened from. Its chevron, the system Back (history.back()) and a reload all land on the same parent, from "Sammlung" and
// from "Entdecken". Real browser, real API: the history entries and `history.state` are the browser's own. From 1024 px (the
// project "desktop") the page stands in the side pane beside its list (DS-59), and the way out is the same.

test.describe("US-QS-32 the chevron of the species page equals system Back, from Entdecken", () => {
  test("US-QS-32 · SG-NAV-05 · Q-46 the chevron, history.back() and a reload land on the catalog the page was opened from", async ({
    page,
    account,
  }, info) => {
    test.setTimeout(120_000);
    const latin = uniqueLatin("Backia");
    await signIn(page, account);
    await proposeSpecies(page, latin);
    await cancelNewPlant(page);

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
    // Back at once, in the frame between the push and its view transition: the Back wins (TransitionRouter, FX-07).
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
    await cancelNewPlant(page);
    await openFromEntdecken(page, latin);
    const pageAddress = addressOf(page);
    // In the split the address keeps the parts of the list (its mode and its search text, DS-59).
    expect(pathOf(pageAddress)).toMatch(/^\/discover\/species\/[^/]+$/);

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

    // The species mode of the Sammlung: the row opens the layer of the species, and "Zum Artprofil" opens its page. The page
    // replaces the entry of the layer, so the chevron, Back and a reload end at the list, not at the layer (SG-NAV-05).
    const parent = "/collection?view=species";
    const openPage = async () => {
      await page.getByRole("button", { name: latin }).first().click();
      expect(addressOf(page)).toContain("sheet=");
      await page.getByRole("button", { name: "Zum Artprofil" }).click();
      await expect(page).toHaveURL(/\/collection\/species\//);
      await expectPage(page, latin, "Zurück zur Sammlung");
    };
    await page.getByRole("link", { name: "Sammlung", exact: true }).click();
    const species = page.getByRole("button", { name: "Arten", exact: true });
    await species.click();
    // The plants stay on screen until the mode has changed: the row of the species is pressed only then.
    await expect(species).toHaveAttribute("aria-pressed", "true");
    await expectAddress(page, parent);
    await openPage();
    const pageAddress = addressOf(page);
    expect(pathOf(pageAddress)).toMatch(/^\/collection\/species\/[^/]+$/);
    await expectPage(page, latin, "Zurück zur Sammlung");
    await expectTabSelected(page, "Sammlung");
    await axeReport(page, info, "species-page-collection", { blocking: true });

    // The chevron, system Back and a reload all end at the list the page was opened from.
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
