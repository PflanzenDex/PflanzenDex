import {
  chooseSpecies,
  createLocation,
  expect,
  expectAnnounced,
  localToday,
  monthDay,
  openPlant,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../support/fixtures";
import { createPlant } from "../support/new-plant";
import { openTabStart } from "../support/tabs";
import type { Page, Request } from "@playwright/test";

// US-QS-32: undo of a bulk move ("Alle n nach … umstellen") and of a bulk watering ("Alle n eintragen"), on the real API.
// The state is read where the keeper reads it; each undo's requests are counted, so a second tap sends nothing more.

/** The time zone of the browser (the device's; the account has none chosen): "today" is computed in it, the server too. */
const ZONE = "Europe/Berlin";

/** Counts the POST requests to a route from now on (the same origin or the API's, by the path). */
function countPosts(page: Page, path: string): () => number {
  let posts = 0;
  page.on("request", (request: Request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname.endsWith(path)) posts += 1;
  });
  return () => posts;
}

/** `YYYY-MM-DD` of the calendar day `offset` days from `base` (UTC arithmetic on a calendar date, no time zone shift). */
function isoDay(base: Date, offset: number): string {
  const day = new Date(base.getTime() + offset * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${day.getUTCFullYear()}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`;
}

/**
 * Edits the care profile of a species from one of its plants, saves it and goes back to the plant (US-BES-09). The plant
 * is opened by its name, so the species has one plant of that name while it is edited.
 */
async function editProfile(
  page: Page,
  plant: string,
  species: string,
  fill: () => Promise<void>,
): Promise<void> {
  await openPlant(page, plant);
  await page.getByRole("tab", { name: "Pflege" }).click();
  await page.getByRole("link", { name: "Pflegeprofil bearbeiten" }).click();
  await fill();
  await page.getByRole("button", { name: `Sichern: ${species}` }).click();
  await expect(page.getByText(`Pflegeprofil für „${species}“ gesichert.`)).toBeVisible();
  await page.getByRole("button", { name: `Zurück zu ${species}` }).click();
}

/** The grouping "Nach Pflegephase" of the Sammlung (US-QS-14, US-QS-19). */
async function openPhaseGrouping(page: Page): Promise<void> {
  await openTabStart(page, "Sammlung");
  await page.getByRole("button", { name: "Ansicht" }).click();
  await page.getByRole("menuitemradio", { name: "Nach Pflegephase" }).click();
}

/** The place a plant's own page names ("Auf einen Blick"; "Standort unbekannt" if none). The grouping shows only the target. */
async function expectPlace(page: Page, marker: string, place: string): Promise<void> {
  await openPlant(page, marker);
  // A listitem takes no name from its text, so the text is matched inside the list.
  const glance = page.getByRole("list", { name: "Auf einen Blick" });
  await expect(glance.getByText(place, { exact: true })).toBeVisible();
}

/** The three plants of the move, each at its own place: the places differ, and one plant has none (US-QS-32). */
async function expectPlaces(page: Page): Promise<void> {
  await expectPlace(page, "Eins", "Fensterbank");
  await expectPlace(page, "Zwei", "Wohnzimmer");
  await expectPlace(page, "Drei", "Standort unbekannt");
}

/** The list "Gießen": the two plants are due (overdue, never watered) and the bulk entry is offered again. */
async function expectDue(page: Page): Promise<void> {
  await expect(page.getByRole("button", { name: "Alle 2 eintragen" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Gießen eintragen bei Nord", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Gießen eintragen bei Ost", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Noch nie gegossen")).toHaveCount(2);
}

test.describe("US-QS-32 Rückgängig bei der Sammelumstellung", () => {
  test.use({ timezoneId: ZONE });

  test("US-QS-32 a bulk move comes back to each plant's own place with one undo; a plant without a place gets none again; a second tap sends nothing more; the places stay after a reload", async ({
    page,
    account,
  }) => {
    // Three locations, three plants and one profile in the UI: a phone needs about two minutes for this setup.
    test.setTimeout(180_000);
    const today = localToday(ZONE);
    const ruhe = uniqueLatin("Umzugia");

    await signIn(page, account);
    await createLocation(page, "Fensterbank");
    await createLocation(page, "Wohnzimmer");
    await createLocation(page, "Keller");
    // A dormancy period that holds today puts the plants in the phase Ruhephase, where the target is the location Keller.
    await proposeSpecies(page, ruhe, { from: monthDay(today, -3), until: monthDay(today, 3) });
    await createPlant(page, { location: "Fensterbank", marker: "Eins" });
    // Made before the target of the species is set: a new plant without a named place takes the target of its species
    // (US-BES-04), so the plant without a place must be made first to stay without one.
    await chooseSpecies(page, ruhe);
    await createPlant(page, { location: null, marker: "Drei" });
    await editProfile(page, "Eins", ruhe, async () => {
      await page
        .getByRole("combobox", { name: `Soll-Standort Ruhephase für „${ruhe}“` })
        .selectOption({ label: "Keller" });
    });
    await chooseSpecies(page, ruhe);
    await createPlant(page, { location: "Wohnzimmer", marker: "Zwei" });

    // The places before the move: three different ones, and the plant without a place says so (US-QS-32).
    await expectPlaces(page);
    await openPhaseGrouping(page);
    await page.getByRole("button", { name: "Alle 3 nach Keller umstellen" }).click();
    // The result stays in its place with the undo (SG-FEED-03); the undo is taken at once, well inside its 8 s.
    await expect(page.getByText("Umgestellt · Rückgängig", { exact: true })).toBeVisible();
    const undo = page.getByRole("button", { name: "Rückgängig: 3 Pflanzen nach Keller" });
    await expect(undo).toBeVisible();

    const posts = countPosts(page, "/specimens/restore-locations");
    // A double click is two taps in a row: the second one must not send a second restore (the write holds its key).
    await undo.dblclick();
    // The restore is shown as its note, a status element of the page: the bulk move's restore does not send it through the
    // shared announcer (a known gap, named in the pull request), so the keeper's view is what this checks.
    await expect(page.getByRole("status").filter({ hasText: "Rückgängig gemacht." })).toBeVisible();
    expect(posts()).toBe(1);
    await expect(page.getByRole("alert")).toHaveCount(0);
    // Each plant is off the target Keller again, so the bulk move is offered again.
    await expect(page.getByRole("button", { name: "Alle 3 nach Keller umstellen" })).toBeVisible();
    await expectPlaces(page);

    // The restored places are kept after a reload: they are read from the server again.
    await page.reload();
    await expectPlaces(page);
  });
});

test.describe("US-QS-32 Rückgängig beim Sammelgießen", () => {
  test.use({ timezoneId: ZONE });

  test("US-QS-32 a bulk watering is taken back as a whole: its entries go, the plants are due again, a second tap sends nothing more, the state stays after a reload", async ({
    page,
    account,
  }) => {
    test.setTimeout(180_000);
    const caught = isoDay(localToday(ZONE), -2);
    const latin = uniqueLatin("Giessia");

    await signIn(page, account);
    await createLocation(page, "Regal");
    // The species waters every day and both plants were caught two days ago: each one is overdue. The interval is set on
    // the first plant (US-BES-09), the second plant joins the species after it.
    await proposeSpecies(page, latin);
    await createPlant(page, { location: "Regal", marker: "Nord", caughtOn: caught });
    await editProfile(page, "Nord", latin, async () => {
      await page.getByLabel(`Gießintervall Wachstumsphase für „${latin}“`).fill("1");
    });
    await chooseSpecies(page, latin);
    await createPlant(page, { location: "Regal", marker: "Ost", caughtOn: caught });

    await openTabStart(page, "Heute");
    await page.getByRole("link", { name: /Gießen$/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Gießen" })).toBeVisible();
    await expectDue(page);

    await page.getByRole("button", { name: "Alle 2 eintragen" }).click();
    // The result and its undo stand for 8 s only, and the rows show the server state (watered today) only after that
    // window, so the undo is checked at once and the entries are checked after the undo (SG-FEED-03).
    await expect(page.getByText("2 gegossen · Rückgängig", { exact: true })).toBeVisible();
    const undo = page.getByRole("button", { name: "Rückgängig: Gießen bei 2 Pflanzen" });
    await expect(undo).toBeVisible();

    const posts = countPosts(page, "/watering/unwater");
    // A double click is two taps in a row: the second one must not send a second undo.
    await undo.dblclick();
    await expectAnnounced(page, "Rückgängig gemacht.");
    expect(posts()).toBe(1);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expectDue(page);

    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Gießen" })).toBeVisible();
    await expectDue(page);
  });
});
