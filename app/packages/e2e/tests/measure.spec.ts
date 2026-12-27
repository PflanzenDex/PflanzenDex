import { axeReport } from "../support/axe";
import {
  expect,
  expectAnnounced,
  layerOf,
  openFirstPlant,
  signIn,
  test,
  uniqueLatin,
} from "../support/fixtures";
import { saveNewPlant } from "../support/new-plant";
import type { Locator, Page } from "@playwright/test";

// Core flow R1: record a measurement (US-WAC-01), signed in, against the real API and database.
async function withSpecimen(page: Page, species: string): Promise<void> {
  // The catalog is the mode "Katalog" of Entdecken (US-QS-14).
  await page.getByRole("link", { name: "Entdecken", exact: true }).click();
  await page.getByRole("button", { name: "Katalog" }).click();
  await page.getByRole("button", { name: "Art vorschlagen" }).first().click();
  const proposal = layerOf(page, "Art vorschlagen");
  // Step 1 holds the name and the growth measure (US-QS-21); the light is optional and sits behind "Mehr Angaben" (US-QS-24).
  await proposal.getByLabel("Lateinischer Name").fill(species);
  await proposal.getByLabel("Wachstumsmaß").selectOption("rosette_diameter");
  // The actions of the form are in the bar of the layer, outside the form element on a phone (US-QS-32).
  await proposal.getByRole("button", { name: "Weiter" }).click();
  await proposal.getByLabel("Vergeilungsanzeichen").fill("Die Rosette streckt sich.");
  await proposal.getByLabel("Erfolgskriterien").fill("Dichte, flache Rosette.");
  await proposal.getByText("Mehr Angaben", { exact: true }).click();
  await proposal.getByLabel("Schwierigkeit").selectOption({ index: 1 });
  await proposal.getByLabel("Standard-Lichtzone").selectOption("3");
  await proposal.getByLabel(/Lichtbedarf/).fill("40000");
  await proposal.getByRole("button", { name: "Vorschlag sichern" }).click();
  await page.getByRole("button", { name: /^(Weitere )?Pflanze anlegen$/ }).click();
  await saveNewPlant(page);
}

/**
 * Messen reads no history (F-0204, US-QS-32): its one plain link "Verlauf ansehen" replaces the sheet by the page "Verlauf" of the
 * plant, which lists the readings, newest first, as plain rows (the growth, the curve and the readings are read there only).
 */
async function openHistory(page: Page): Promise<Locator> {
  await page.getByRole("link", { name: "Verlauf ansehen" }).click();
  await expect(page).toHaveURL(/[?&]page=verlauf\b/);
  const readings = page.getByRole("grid", { name: "Messungen und Fotos" });
  await expect(readings).toBeVisible();
  return readings;
}

/** "Messen" of the plant's page opens the sheet. */
async function openMeasure(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Messen: / }).click();
  await expect(page.getByRole("dialog", { name: "Messen" })).toBeVisible();
}

/** Back from the page "Verlauf" is the plant page, never the sheet that the link replaced; "Messen" opens again from there. */
async function backToMeasure(page: Page): Promise<void> {
  await page.goBack();
  await expect(page).not.toHaveURL(/[?&]page=verlauf\b/);
  await openMeasure(page);
}

/**
 * "Messung sichern", then the announced result and the closed sheet with the plant's page below it (US-QS-32, SG-FORM-06): the
 * next step starts once the entry is saved, not while the save runs (issue 2535).
 */
async function saveMeasurement(page: Page, result: RegExp): Promise<void> {
  await page.getByRole("button", { name: "Messung sichern" }).click();
  await expectAnnounced(page, result);
  await expect(page.getByRole("dialog", { name: "Messen" })).toHaveCount(0);
}

test.describe("US-WAC-01 Messung erfassen", () => {
  test("US-WAC-01 record a measurement, see it in the fact line and in the history, and find it again after reloading", async ({
    page,
    account,
  }, info) => {
    await signIn(page, account);
    // A species of its own: a database with the dev seed already holds "Echeveria elegans", and the proposal is refused (409).
    await withSpecimen(page, uniqueLatin("Echeveria"));
    await openFirstPlant(page);
    await openMeasure(page);

    await expect(page.getByText("noch keine Messung").first()).toBeVisible();
    await expect(page.getByText("Was messen?")).toBeVisible();
    await expect(page.getByText("Rosettendurchmesser.")).toBeVisible();
    // The sheet reads no history: no "Messverlauf", no second view inside it (F-0204).
    await expect(page.getByRole("button", { name: /Messverlauf/ })).toHaveCount(0);
    await axeReport(page, info, "measure-empty");

    const form = page.getByRole("form", { name: "Messung erfassen" });
    await form.getByLabel(/^Messwert/).fill("12,5");
    // The note is optional and sits behind "Mehr Angaben" (US-QS-24).
    await form.getByText("Mehr Angaben", { exact: true }).click();
    await form.getByLabel("Notiz (optional)").fill("nach dem Umtopfen");

    // Value and unit are joined by a non-breaking space (US-QS-24); `\s` matches it.
    await saveMeasurement(page, /Gesichert: 12,5\scm am \d\d\.\d\d\.\d{4}\./);
    // The sheet is closed and the plant's page shows the saved value (SG-SHEET-01, SG-FEED-01).
    const last = page.getByText(/^Letzte Messung: 12,5\scm$/);
    await expect(last).toBeVisible();
    await axeReport(page, info, "measure-erfasst");

    // Back-filling: an earlier date and the quality "Etiolated/thin".
    await openMeasure(page);
    // The address of the form opens its sheet again after a reload (US-QS-32).
    await page.reload();
    await expect(page.getByRole("dialog", { name: "Messen" })).toBeVisible();
    const facts = page.getByRole("dialog", { name: "Messen" }).getByText(/Letzte Messung/);
    await expect(facts.locator("xpath=following-sibling::dd")).toContainText("12,5 cm");
    await form.getByLabel(/^Messwert/).fill("10");
    await form.getByLabel("Datum").fill("2026-01-02");
    await form.getByLabel("Qualität").selectOption("etiolated");
    await saveMeasurement(page, /Gesichert: 10\scm am 02\.01\.2026\./);
    // The last measurement is the one with the newer date, not the one entered last.
    await expect(last).toBeVisible();

    // Nothing is lost silently (P-10): after reloading the measurements from the database are there again.
    await page.reload();
    await expect(last).toBeVisible();

    // The history is the page "Verlauf" of the plant: the readings as plain rows, the newest first, without a photo form each.
    await openMeasure(page);
    const readings = await openHistory(page);
    await expect(readings.getByRole("row")).toHaveCount(2);
    await expect(readings.getByRole("row").nth(0)).toContainText(/^12,5\scm · /);
    await expect(readings.getByRole("row").nth(0)).toContainText("nach dem Umtopfen");
    await expect(readings.getByRole("row").nth(1)).toContainText("10 cm · 02.01.2026");
    await expect(page.getByText("Foto hinzufügen")).toHaveCount(0);
    await axeReport(page, info, "measure-verlauf");
    await backToMeasure(page);
  });

  test("US-WAC-01 an invalid input is rejected and writes nothing", async ({ page, account }) => {
    await signIn(page, account);
    // A species of its own, as above: a retry on the same database would find "Aloe polyphylla" and be refused (409).
    await withSpecimen(page, uniqueLatin("Aloe"));
    await openFirstPlant(page);
    await page.getByRole("button", { name: /^Messen: / }).click();
    const form = page.getByRole("form", { name: "Messung erfassen" });
    for (const value of ["abc", "-3"]) {
      await form.getByLabel(/^Messwert/).fill(value);
      await page.getByRole("button", { name: "Messung sichern" }).click();
      await expect(page.getByRole("alert")).toContainText("Gib eine Zahl ab 0 an");
    }
    // Nothing was written: the fact line still says so (P-10).
    await expect(page.getByText("noch keine Messung").first()).toBeVisible();
  });
});
