import { expect, proposeSpecies, signIn, test, uniqueLatin } from "../support/fixtures";
import { cancelNewPlant } from "../support/new-plant";
import { expectTabSelected, isSplit, openFromEntdecken } from "../support/species-page";

// US-QS-32 (DS-59, SG-NAV-04): from 1024 px (the project "desktop") the species page stands in the side pane of its frame beside
// its list, like the detail of a split view; below it the page is a page of its own. Real browser, real API.

test.describe("US-QS-32 · DS-59 · SG-NAV-04 the species page beside its list from 1024 px", () => {
  test("US-QS-32 · DS-59 from 1024 px the page stands in the pane and the catalog keeps its search; below it the page is a page of its own", async ({
    page,
    account,
  }) => {
    test.setTimeout(120_000);
    const latin = uniqueLatin("Splitia");
    await signIn(page, account);
    await proposeSpecies(page, latin);
    await cancelNewPlant(page);
    await openFromEntdecken(page, latin);
    const pane = page.locator("[data-page-pane]");
    const search = page.getByLabel("Lateinischer oder deutscher Name");
    if (isSplit(page)) {
      await expect(pane).toBeVisible();
      await expect(pane.getByRole("heading", { level: 2, name: latin })).toBeVisible();
      // The list stays beside the page, with the search that found the species, and the bar keeps "Entdecken".
      await expect(search).toHaveValue(latin);
      await expect(page.getByRole("heading", { level: 1, name: "Entdecken" })).toBeVisible();
      await expectTabSelected(page, "Entdecken");
      // Back closes the pane and leaves the list as it was.
      await page.goBack();
      await expect(pane).toHaveCount(0);
      await expect(search).toHaveValue(latin);
    } else {
      await expect(pane).toHaveCount(0);
      await expect(search).toHaveCount(0);
    }
  });
});
