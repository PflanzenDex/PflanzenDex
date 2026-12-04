import { expect, expectAnnounced, layerOf } from "./fixtures";
import type { Locator, Page } from "@playwright/test";

/**
 * The form "Pflanze anlegen" of the chosen species: the long form in the create sheet at full height (US-QS-32, SG-SHEET-09).
 * Its fields are in the form, its action "Anlegen" in the top bar of the sheet, outside the form element.
 */
export function plantForm(page: Page): Locator {
  return layerOf(page, "Pflanze anlegen").getByRole("form", { name: "Pflanze anlegen" });
}

/** The action of the form "Pflanze anlegen": the confirming button in the top bar of the create sheet. */
export function newPlantAction(page: Page): Locator {
  return layerOf(page, "Pflanze anlegen").getByRole("button", { name: "Anlegen", exact: true });
}

/**
 * After the save the sheet is gone and the page of the new plant is open above the list (SG-SHEET-09): Escape closes it, and
 * the list of the plants shows again.
 */
export async function closeNewPlantPage(page: Page): Promise<void> {
  await expect(page.getByRole("tab", { name: "Überblick", selected: true })).toBeVisible();
  await expectAnnounced(page, "ist angelegt");
  await page.keyboard.press("Escape");
  // The layer is gone with its address: the next step does not meet a layer that is still leaving.
  await expect(page).not.toHaveURL(/sheet=/);
  await expect(page.getByRole("tab", { name: "Überblick" })).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Sammlung" })).toBeVisible();
}

/** Saves the form "Pflanze anlegen" and ends on the list of the plants again. */
export async function saveNewPlant(page: Page): Promise<void> {
  await newPlantAction(page).click();
  await closeNewPlantPage(page);
}

/** Creates the plant of the chosen species ("Pflanze anlegen"); the marker and the cutting are optional. */
export async function createPlant(
  page: Page,
  options: { location: string; marker?: string; cutting?: boolean },
): Promise<void> {
  const form = plantForm(page);
  await form.getByLabel("Standort", { exact: true }).selectOption({ label: options.location });
  if (options.marker) await form.getByLabel(/^Kennzeichen/).fill(options.marker);
  if (options.cutting) await form.getByLabel("Das ist ein Steckling").check();
  await saveNewPlant(page);
}

/** Leaves the create sheet without a plant ("Abbrechen"): the sheet is a modal layer, so the page behind is reachable only after it. */
export async function cancelNewPlant(page: Page): Promise<void> {
  await layerOf(page, "Pflanze anlegen")
    .getByRole("button", { name: "Abbrechen", exact: true })
    .click();
  await expect(page).not.toHaveURL(/sheet=new-plant/);
}
