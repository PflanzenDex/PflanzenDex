import { axeReport } from "../support/axe";
import {
  addLocation,
  expectAnnounced,
  layerOf,
  listRow,
  openLocations,
  openPlant,
  proposeSpecies,
  signIn,
  signInAtLight,
  uniqueLatin,
  expect,
  test,
} from "../support/fixtures";
import { saveNewPlant } from "../support/new-plant";

// Core flow R1: set up locations and light zones (US-LIC-05), signed in, against the real API and database.
test.describe("US-LIC-05 locations and light zones", () => {
  test("US-LIC-05 new account sees the empty state with the next action (P-09)", async ({
    page,
    account,
  }, info) => {
    await signInAtLight(page, account);
    await expect(page.getByRole("heading", { level: 2, name: "Lichtzonen (0)" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Standorte (0)" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Standard-Lichtzonen übernehmen" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Lichtzone anlegen", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Standort anlegen", exact: true })).toBeVisible();
    await axeReport(page, info, "light-empty");
  });

  test("US-LIC-05 adopt default lamps, create location and assign light zone", async ({
    page,
    account,
  }, info) => {
    await signInAtLight(page, account);
    await page.getByRole("button", { name: "Standard-Lichtzonen übernehmen" }).click();
    await expect(listRow(page, "Zone 2")).toBeVisible();
    await expect(page.getByText("bis 15.000 Lux")).toBeVisible();

    await addLocation(page);
    const form = page.getByRole("form", { name: "Standort anlegen" });
    await form.getByLabel("Name").fill("Balkon");
    await form.getByLabel("Lichtzone").selectOption({ label: "Zone 3" });
    await form
      .getByRole("group", { name: "Innen oder außen" })
      .getByRole("button", { name: "Außen" })
      .click();
    await page.locator("button[data-form-bar]", { hasText: "Anlegen" }).click();

    await expect(listRow(page, "Balkon")).toBeVisible();
    await expect(page.getByText("Zone 3 · außen")).toBeVisible();
    await axeReport(page, info, "light-eingerichtet", { blocking: true });

    // Nothing is lost silently (P-10): after reloading the data from the database is there again.
    await page.reload();
    await openLocations(page);
    await expect(listRow(page, "Balkon")).toBeVisible();
  });

  test("US-LIC-05 · US-BES-08 a location without light zone says so in its row, with no hint button", async ({
    page,
    account,
  }) => {
    await signInAtLight(page, account);
    await addLocation(page);
    const form = page.getByRole("form", { name: "Standort anlegen" });
    await form.getByLabel("Name").fill("Regal");
    await page.locator("button[data-form-bar]", { hasText: "Anlegen" }).click();
    // The result is only announced, no toast lies over the list (SG-FEED-01, issue 1836).
    await expectAnnounced(page, "Standort angelegt");
    // The row says what is missing and opens the location, where the zone is set (US-LIC-05, owner answer Q-110).
    await expect(listRow(page, "Regal")).toContainText("Lichtzone fehlt");
    await expect(page.getByRole("button", { name: /^Hinweise/ })).toHaveCount(0);
  });
});

test.describe("US-PHA-03 the way from a plant to the locations", () => {
  test("US-PHA-03 'Standorte verwalten' on a plant page opens at the section Standorte, and Back returns to the plant", async ({
    page,
    account,
  }) => {
    const latin = uniqueLatin("Standortia");
    await signIn(page, account);
    await proposeSpecies(page, latin);
    await saveNewPlant(page);
    await openPlant(page, latin);

    // Without any location the tab "Standort" of the plant offers the management (US-PHA-03); the page arrives at the
    // locations (US-QS-19).
    await page.getByRole("tab", { name: "Standort" }).click();
    const manage = page.getByRole("button", { name: "Standorte verwalten" });
    await manage.click();
    const heading = page.getByRole("heading", { level: 2, name: "Standorte (0)" });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();

    await page.goBack();
    await expect(page.getByRole("tab", { name: "Standort", selected: true })).toBeVisible();
    await expect(manage).toBeVisible();
  });
});

test.describe("US-LIC-05 own light zones", () => {
  test("US-LIC-05 create own light zone", async ({ page, account }) => {
    await signInAtLight(page, account);
    await page.getByRole("button", { name: "Lichtzone anlegen", exact: true }).click();
    const form = page.getByRole("form", { name: "Lichtzone anlegen" });
    await form.getByLabel("Name").fill("Fensterbank");
    await form.getByLabel("Lux-Obergrenze").fill("8000");
    await layerOf(page, "Lichtzone").getByRole("button", { name: "Lichtzone anlegen" }).click();
    await expect(listRow(page, "Fensterbank")).toBeVisible();
    await expect(page.getByText("bis 8.000 Lux")).toBeVisible();
  });
});

test.describe("US-LIC-01 determine the zone of a species", () => {
  test("US-LIC-01 derives the zone from lux need and default level and explains the result", async ({
    page,
    account,
  }) => {
    await signInAtLight(page, account);
    await page.getByRole("button", { name: "Standard-Lichtzonen übernehmen" }).click();
    await expect(listRow(page, "Zone 2")).toBeVisible();

    // The confirmation is only announced (SG-FEED-01, US-QS-32); no toast covers the row of the reference.
    await expectAnnounced(page, "Standard-Lichtzonen übernommen.");
    await page.getByRole("link", { name: "Lichtbedarf und Einstufung" }).click();
    // The page opens on the overview "Übersicht"; the zone of a species is its segment "Lichtbedarf" (US-LIC-01, Q-125).
    await page
      .getByRole("group", { name: "Teil der Lichtangaben" })
      .getByRole("button", { name: "Lichtbedarf", exact: true })
      .click();
    const form = page.getByRole("form", { name: "Zone ermitteln" });
    await form.getByLabel("Lichtbedarf der Art").fill("15000");
    await form.getByRole("button", { name: "Zone ermitteln" }).click();
    await expect(form.getByText("Lichtzone: Zone 2")).toBeVisible();

    await form.getByLabel("Lichtbedarf der Art").fill("100000");
    await form.getByLabel("Sonnenliebende C3-Pflanze mit weichem Blatt").check();
    await form.getByRole("button", { name: "Zone ermitteln" }).click();
    await expect(form.getByText("Lichtzone: Zone 2")).toBeVisible();
    await expect(form.getByText(/nicht automatisch in eine stärkere Zone/)).toBeVisible();

    await form.getByLabel("Sonnenliebende C3-Pflanze mit weichem Blatt").uncheck();
    await form.getByRole("button", { name: "Zone ermitteln" }).click();
    await expect(form.getByText("Lichtzone: Zone 4")).toBeVisible();
  });
});
