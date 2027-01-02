import { expect, expectAnnounced, layerOf } from "./fixtures";
import type { Locator, Page } from "@playwright/test";

/**
 * The form "Pflanze anlegen" of the chosen species: the long form in the create sheet at full height (US-QS-32, SG-SHEET-09).
 * Its fields are in the form, its action "Anlegen" in the top bar of the sheet, outside the form element.
 */
export function plantForm(page: Page): Locator {
  return layerOf(page, "Pflanze").getByRole("form", { name: "Pflanze anlegen" });
}

/** The action of the form "Pflanze anlegen": the confirming button in the top bar of the create sheet. */
export function newPlantAction(page: Page): Locator {
  return layerOf(page, "Pflanze").getByRole("button", { name: "Anlegen", exact: true });
}

/**
 * After the save the sheet is gone and the page of the new plant is open above the list (SG-SHEET-09). It is a page and no
 * layer, so the system Back leaves it, as its chevron does (SG-NAV-05); Escape closes layers only. The list shows again.
 */
export async function closeNewPlantPage(page: Page): Promise<void> {
  await expect(page.getByRole("tab", { name: "Überblick", selected: true })).toBeVisible();
  await expectAnnounced(page, "ist angelegt");
  // The sheet is gone with its address: Back leaves the page of the plant, not a sheet that is still leaving.
  await expect(page).toHaveURL(/\/collection\/plant\/[^?]+$/);
  await page.goBack();
  await expect(page.getByRole("tab", { name: "Überblick" })).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Sammlung" })).toBeVisible();
}

/** Saves the form "Pflanze anlegen" and ends on the list of the plants again. */
export async function saveNewPlant(page: Page): Promise<void> {
  await newPlantAction(page).click();
  await closeNewPlantPage(page);
}

/**
 * Creates the plant of the chosen species ("Pflanze anlegen"); the marker and the cutting are optional. `location` null
 * keeps the plant without a place ("Standort unbekannt"); `caughtOn` (YYYY-MM-DD) is the catch date, else today.
 */
export async function createPlant(
  page: Page,
  options: { location: string | null; marker?: string; cutting?: boolean; caughtOn?: string },
): Promise<void> {
  const form = plantForm(page);
  await form
    .getByLabel("Standort", { exact: true })
    .selectOption({ label: options.location ?? "Standort unbekannt" });
  if (options.marker) await form.getByLabel(/^Kennzeichen/).fill(options.marker);
  if (options.cutting) await form.getByLabel("Das ist ein Steckling").check();
  // The catch date is a field of the form itself (a native date input, preset to today).
  if (options.caughtOn) await form.getByLabel("Fangdatum", { exact: true }).fill(options.caughtOn);
  await saveNewPlant(page);
}

/** Leaves the create sheet without a plant ("Abbrechen"): the sheet is a modal layer, so the page behind is reachable only after it. */
export async function cancelNewPlant(page: Page): Promise<void> {
  await layerOf(page, "Pflanze").getByRole("button", { name: "Abbrechen", exact: true }).click();
  await expect(page).not.toHaveURL(/sheet=new-plant/);
}
