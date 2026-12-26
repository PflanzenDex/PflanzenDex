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
import { addressOf, expectAddress, openFromEntdecken } from "../support/species-page";
import type { Page } from "@playwright/test";

// SG-FORM-06, US-QS-32, US-BES-09, P-10 (issue 3276): the system's Back (gesture, back key, browser button: page.goBack())
// on both pages "Mein Pflegeprofil", of a species and of a plant, with changed input. Real browser, real history: the
// keeper gets to the page by taps, as on the phone, and by a direct link and a reload.

const question = (page: Page) => page.getByRole("dialog", { name: "Eingabe verwerfen?" });
const HINTS = /^Eigene Hinweise für/;
const field = (page: Page) => page.getByRole("textbox", { name: HINTS });
/** The same field behind the question: a modal dialog takes the page out of the accessibility tree. */
const behind = (page: Page) => page.getByRole("textbox", { name: HINTS, includeHidden: true });
const keep = (page: Page) => page.getByRole("button", { name: "Weiter bearbeiten" }).click();
const discard = (page: Page) => page.getByRole("button", { name: "Eingabe verwerfen" }).click();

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
async function openSpeciesCarePage(page: Page): Promise<Opened> {
  const latin = await ownPlant(page, "Regal");
  await openFromEntdecken(page, latin);
  await page.getByRole("tab", { name: "Pflege" }).click();
  const below = addressOf(page);
  await page.getByRole("link", { name: "Pflegeprofil bearbeiten" }).click();
  await expect(field(page)).toBeVisible();
  return { below, further: "/discover" };
}

/** The care profile of a plant by the taps of the keeper: Sammlung, the plant, "Pflege", its button. */
async function openPlantCarePage(page: Page): Promise<Opened> {
  const latin = await ownPlant(page, "Fensterbank");
  await openPlant(page, latin);
  await page.getByRole("tab", { name: "Pflege" }).click();
  const below = addressOf(page);
  await page.getByRole("link", { name: "Pflegeprofil bearbeiten" }).click();
  await expect(field(page)).toBeVisible();
  return { below, further: "/collection" };
}

const PAGES = [
  { of: "a species", open: openSpeciesCarePage },
  { of: "a plant", open: openPlantCarePage },
] as const;

/** System Back with changed input: the question shows, the page and its input stay. */
async function expectBackAsks(page: Page, at: string, input: string): Promise<void> {
  await page.goBack();
  await expect(question(page)).toBeVisible();
  await expectAddress(page, at);
  await expect(behind(page)).toHaveValue(input);
}

for (const { of, open } of PAGES) {
  test.describe(`US-QS-32 · SG-FORM-06 the care profile page of ${of} and the system's Back`, () => {
    test("US-QS-32 · SG-FORM-06 · US-BES-09 asks with changed input, keeps it on staying, leaves on discard", async ({
      page,
      account,
    }) => {
      test.setTimeout(150_000);
      await signIn(page, account);
      const opened = await open(page);
      const at = addressOf(page);
      await field(page).fill("Nicht zu nass");

      await expectBackAsks(page, at, "Nicht zu nass");
      // Another Back while the question is open leaves nothing either.
      await expectBackAsks(page, at, "Nicht zu nass");
      await keep(page);
      await expect(question(page)).toBeHidden();
      await expect(field(page)).toHaveValue("Nicht zu nass");
      await expectAddress(page, at);

      // The question again, and this time the input goes: Back leads to the page before.
      await expectBackAsks(page, at, "Nicht zu nass");
      await discard(page);
      await expectAddress(page, opened.below);
      await expect(field(page)).toBeHidden();

      // A second Back works as usual.
      await page.goBack();
      await expect.poll(() => new URL(page.url()).pathname).toBe(opened.further);
      await expect(question(page)).toBeHidden();
    });

    test("US-QS-32 · SG-FORM-06 leaves at once without a change, and asks after a reload and a direct link", async ({
      page,
      account,
    }) => {
      test.setTimeout(150_000);
      await signIn(page, account);
      const opened = await open(page);
      const at = addressOf(page);

      await page.goBack();
      await expectAddress(page, opened.below);
      await expect(question(page)).toBeHidden();
      await expect(field(page)).toBeHidden();

      // A reload keeps the entries below the page.
      await page.goForward();
      await expect(field(page)).toBeVisible();
      await page.reload();
      await field(page).fill("Nach Reload");
      await expectBackAsks(page, at, "Nach Reload");
      await discard(page);
      await expectAddress(page, opened.below);

      // A direct link has no entry of the app below the page.
      await page.goto(at);
      await field(page).fill("Direkt");
      await expectBackAsks(page, at, "Direkt");
      await discard(page);
      await expectAddress(page, opened.below);
    });
  });
}

test.describe("US-QS-32 Q-98 an old address of a care profile opens the page", () => {
  test("US-QS-32 Q-98 ?sheet=care of a species and ?sheet=profil-<id> of a plant open the page", async ({
    page,
    account,
  }) => {
    test.setTimeout(150_000);
    await signIn(page, account);
    const species = await openSpeciesCarePage(page);
    const speciesPath = new URL(species.below, "http://app.test").pathname;
    await page.goto(`${speciesPath}?sheet=care`);
    await expect(field(page)).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe("care-profile");

    await openPlantCarePage(page);
    const plantPath = new URL(page.url()).pathname;
    const id = plantPath.split("/").at(-1) ?? "";
    await page.goto(`${plantPath}?sheet=profil-${id}`);
    await expect(field(page)).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe("care-profile");
  });
});
