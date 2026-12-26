import { createLocation, expect, openPlant, proposeSpecies, uniqueLatin } from "./fixtures";
import { createPlant } from "./new-plant";
import { addressOf, expectAddress, openFromEntdecken } from "./species-page";
import type { Page } from "@playwright/test";

// Both pages "Mein Pflegeprofil", of a species and of a plant, reached by the taps of the keeper (US-QS-32, US-BES-09).

export const question = (page: Page) => page.getByRole("dialog", { name: "Eingabe verwerfen?" });
const HINTS = /^Eigene Hinweise für/;
export const field = (page: Page) => page.getByRole("textbox", { name: HINTS });
/** The same field behind the question: a modal dialog takes the page out of the accessibility tree. */
export const behind = (page: Page) =>
  page.getByRole("textbox", { name: HINTS, includeHidden: true });
export const keep = (page: Page) => page.getByRole("button", { name: "Weiter bearbeiten" }).click();
export const discard = (page: Page) =>
  page.getByRole("button", { name: "Eingabe verwerfen" }).click();

type Opened = {
  /** The address of the page the care profile was opened from, and of the one below that. */
  below: string;
  further: string;
};

/** A plant of a new species at a new location: the care profile of a species has its form only with a plant of it. */
async function ownPlant(page: Page, location: string): Promise<string> {
  const latin = uniqueLatin("Careia");
  await createLocation(page, location);
  await proposeSpecies(page, latin);
  await createPlant(page, { location });
  return latin;
}

/** The care profile of a species by the taps of the keeper: Entdecken, the catalog, the species, "Pflege", its button. */
export async function openSpeciesCarePage(page: Page): Promise<Opened> {
  const latin = await ownPlant(page, "Regal");
  await openFromEntdecken(page, latin);
  await page.getByRole("tab", { name: "Pflege" }).click();
  const below = addressOf(page);
  await page.getByRole("link", { name: "Pflegeprofil bearbeiten" }).click();
  await expect(field(page)).toBeVisible();
  return { below, further: "/discover" };
}

/** The care profile of a plant by the taps of the keeper: Sammlung, the plant, "Pflege", its button. */
export async function openPlantCarePage(page: Page): Promise<Opened> {
  const latin = await ownPlant(page, "Fensterbank");
  await openPlant(page, latin);
  await page.getByRole("tab", { name: "Pflege" }).click();
  const below = addressOf(page);
  await page.getByRole("link", { name: "Pflegeprofil bearbeiten" }).click();
  await expect(field(page)).toBeVisible();
  return { below, further: "/collection" };
}

export const PAGES = [
  { of: "a species", open: openSpeciesCarePage },
  { of: "a plant", open: openPlantCarePage },
] as const;

/** System Back with changed input: the question shows, the page and its input stay. */
export async function expectBackAsks(page: Page, at: string, input: string): Promise<void> {
  await page.goBack();
  await expect(question(page)).toBeVisible();
  await expectAddress(page, at);
  await expect(behind(page)).toHaveValue(input);
}
