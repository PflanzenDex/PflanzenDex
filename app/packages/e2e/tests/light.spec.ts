import { axeReport } from "../support/axe";
import {
  addLocation,
  expectAnnounced,
  listRow,
  openLocations,
  showLocations,
  signInAtLight,
  expect,
  test,
} from "../support/fixtures";

// Core flow R1: set up locations and light zones (US-LIC-05), signed in, against the real API and database.
test.describe("US-LIC-05 locations and light zones", () => {
  test("US-LIC-05 new account sees the empty state with the next action (P-09)", async ({
    page,
    account,
  }, info) => {
    await signInAtLight(page, account);
    await expect(page.getByRole("heading", { name: "Noch keine Lichtzonen" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Standard-Lichtzonen übernehmen" }),
    ).toBeVisible();
    await showLocations(page);
    await expect(page.getByRole("heading", { name: "Noch keine Standorte" })).toBeVisible();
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
    await page.locator("button[data-form-bar]", { hasText: "Standort anlegen" }).click();

    await expect(listRow(page, "Balkon")).toBeVisible();
    await expect(page.getByText("Zone 3 · außen")).toBeVisible();
    await axeReport(page, info, "light-eingerichtet", { blocking: true });

    // Nothing is lost silently (P-10): after reloading the data from the database is there again.
    await page.reload();
    await openLocations(page);
    await showLocations(page);
    await expect(listRow(page, "Balkon")).toBeVisible();
  });

  test("US-LIC-05 location without light zone appears in the hints with the next action", async ({
    page,
    account,
  }) => {
    await signInAtLight(page, account);
    await addLocation(page);
    const form = page.getByRole("form", { name: "Standort anlegen" });
    await form.getByLabel("Name").fill("Regal");
    await page.locator("button[data-form-bar]", { hasText: "Standort anlegen" }).click();
    // The result is only announced, no toast lies over "Hinweise (1)" (SG-FEED-01, issue 1836).
    await expectAnnounced(page, "Standort angelegt");
    await page.getByRole("button", { name: "Hinweise (1)" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Hinweise" })).toBeVisible();
    // The hint is a row that names the location and opens it, where the zone is set (US-LIC-05, issue 1954).
    await expect(page.getByRole("button", { name: /^Regal: Lichtzone fehlt/ })).toBeVisible();
  });
});

test.describe("US-LIC-05 own light zones", () => {
  test("US-LIC-05 create own light zone", async ({ page, account }) => {
    await signInAtLight(page, account);
    await page.getByRole("button", { name: "Neue Lichtzone" }).click();
    const form = page.getByRole("form", { name: "Lichtzone anlegen" });
    await form.getByLabel("Name").fill("Fensterbank");
    await form.getByLabel("Lux-Obergrenze").fill("8000");
    await page.getByRole("button", { name: "Lichtzone anlegen" }).click();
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

    // The confirmation is only announced (SG-FEED-01, US-QS-32); no toast covers the reference button.
    await expectAnnounced(page, "Standard-Lichtzonen übernommen.");
    await page.getByRole("button", { name: "Lichtbedarf und Einstufung" }).click();
    // The layer opens on the overview "Übersicht"; the zone of a species is its segment "Lichtbedarf" (US-LIC-01, Q-125).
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
