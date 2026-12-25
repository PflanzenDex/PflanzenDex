import { axeReport } from "../support/axe";
import {
  chooseSpecies,
  createLocation,
  expect,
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
import type { Page, TestInfo } from "@playwright/test";

// Care phases (US-PHA-01), signed in, against the real API and database. The browser flow creates the locations, the
// species (the dormancy period from the catalog proposal or from the keeper's care profile), the plants, a cutting and an
// archived plant in the UI, then reads the grouping "Nach Pflegephase" of the Sammlung. The phase derivation is also
// covered by `packages/api/src/care/care-phases.test.ts` against the real database.

/** The time zone of the browser (the device's; the account has none chosen): "today" is computed in it, the server too. */
const ZONE = "Europe/Berlin";

/** The own care profile of a species, opened from one of its plants: the tab "Pflege", its section "Pflegeprofil" (US-BES-09). */
async function openCareProfile(page: Page, plant: string): Promise<void> {
  await openPlant(page, plant);
  await page.getByRole("tab", { name: "Pflege" }).click();
  await page.getByRole("link", { name: "Pflegeprofil bearbeiten" }).click();
}

/**
 * Leaves the page of a species' profile with its chevron, back to the plant it was opened from: on the tab "Pflege", with
 * the focus on the opener (US-QS-23). The plant carries the name of its species here.
 */
async function closeCareProfile(page: Page, species: string): Promise<void> {
  await page.getByRole("button", { name: `Zurück zu ${species}` }).click();
  await expect(page.getByRole("button", { name: `Sichern: ${species}` })).toBeHidden();
  await expect(page.getByRole("tab", { name: "Pflege" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("link", { name: "Pflegeprofil bearbeiten" })).toBeFocused();
}

/**
 * Sets the target location of the dormancy phase and, when given, the dormancy period in the editor of the care profile
 * (US-BES-09, FR-PHA-02). The fields are one scrolling list on the page, not split into steps (US-QS-15, issue 2418); the save is in the form's bar.
 */
async function setProfile(
  page: Page,
  species: string,
  profile: { target: string; dormancy?: { from: string; until: string } },
): Promise<void> {
  await openCareProfile(page, species);
  await page
    .getByRole("combobox", { name: `Soll-Standort Ruhephase für „${species}“` })
    .selectOption({ label: profile.target });
  if (profile.dormancy) {
    const { from, until } = profile.dormancy;
    const parts: [label: string, value: string][] = [
      [`Ruhephase von (Monat) für „${species}“`, from.slice(0, 2)],
      [`Ruhephase von (Tag) für „${species}“`, from.slice(3, 5)],
      [`Ruhephase bis (Monat) für „${species}“`, until.slice(0, 2)],
      [`Ruhephase bis (Tag) für „${species}“`, until.slice(3, 5)],
    ];
    for (const [label, value] of parts) {
      await page.getByRole("combobox", { name: label }).selectOption(String(Number(value)));
    }
  }
  await page.getByRole("button", { name: `Sichern: ${species}` }).click();
  await expect(page.getByText(`Pflegeprofil für „${species}“ gesichert.`)).toBeVisible();
  await closeCareProfile(page, species);
}

/** A shortcut off the changed page form asks first, and a discard follows the key (US-BES-09, US-QS-11, SG-FORM-06). */
async function expectShortcutAsks(page: Page, species: string): Promise<void> {
  await openCareProfile(page, species);
  const target = page.getByRole("combobox", { name: `Soll-Standort Ruhephase für „${species}“` });
  await target.selectOption({ label: "Fensterbank" });
  // The focus leaves the field first: a key typed into a field is no shortcut.
  await page.getByRole("heading", { level: 1, name: "Pflegeprofil" }).click();
  await page.keyboard.press("h");
  await page.getByRole("button", { name: "Eingabe verwerfen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Heute" })).toBeVisible();
}

/** Archives a plant from its menu "Mehr" in one tap (US-BES-07, issue 2436): no form, the row of the plant says it in its place with its undo. */
async function archivePlant(page: Page, plant: string): Promise<void> {
  await openPlant(page, plant);
  await page.getByRole("button", { name: "Mehr" }).click();
  await page.getByRole("menuitem", { name: "Pflanze archivieren" }).click();
  // The row of the plant holds the result and its undo ("„<Name>“ archiviert · Rückgängig", a paragraph, no status: the live region
  // says it to a screen reader, SG-FEED-04), so the undo button is the sign that the archive worked.
  await expect(page.getByRole("button", { name: /^Rückgängig: / })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Sammlung" })).toBeVisible();
}

/** The grouping "Nach Pflegephase" of the Sammlung: the plants with a phase, by phase (US-QS-14, US-QS-19). */
async function openPhaseGrouping(page: Page): Promise<void> {
  await openTabStart(page, "Sammlung");
  await page.getByRole("button", { name: "Ansicht" }).click();
  await page.getByRole("menuitemradio", { name: "Nach Pflegephase" }).click();
}

/**
 * The grouping shows each plant with the phase of today, its target location and what the view says next: the groups are
 * sections of one list with a count each, and no chips stand above them (US-QS-15, SG-LIST-06; US-PHA-01, P-08, P-09).
 */
async function expectPhases(
  page: Page,
  info: TestInfo,
  names: { ruhe: string; profil: string; wachs: string },
): Promise<void> {
  const { ruhe, profil, wachs } = names;
  // The row of the grid: the link that opens the plant and, where one is due, the button "Umstellen: <name>".
  const row = (name: string) => page.getByRole("row", { name });
  const [DORMANCY, GROWTH] = ["Ruhephase · 2 Pflanzen", "Wachstumsphase · 1 Pflanze"] as const;
  const dormancy = page.getByRole("region", { name: DORMANCY, exact: true });
  const growth = page.getByRole("region", { name: GROWTH, exact: true });
  // No chips stand above the sections (SG-LIST-06, issue 2784): each phase is a section with its heading and its count.
  await expect(dormancy.getByRole("heading", { level: 3 })).toBeVisible();
  await expect(page.getByRole("group", { name: "Zur Pflegephase springen" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Zur Pflegephase springen" })).toHaveCount(0);
  // Dormancy today: the plant at Fensterbank stands off its target Keller, so the row carries the one action that moves it
  // (US-QS-32, SG-LIST-03). The row is named by the plant's title and names the target it has to move to.
  await expect(row(ruhe)).toContainText("Soll-Standort: Keller");
  await expect(row(ruhe)).not.toContainText("Soll-Phase");
  await expect(page.getByRole("button", { name: `Umstellen: ${ruhe}` })).toBeVisible();
  // The plant at its target shows no place (owner answer Q-82).
  await expect(row(profil)).toContainText("Nächster Wechsel zur Wachstumsphase:");
  await expect(row(profil)).not.toContainText("Standort");
  await expect(dormancy.getByRole("row")).toHaveCount(2);
  await axeReport(page, info, "carePhases-list", { blocking: true });
  // Growth today: no target location, so it is unknown and the view says what to do (P-08, P-09); the keeper scrolls to its section.
  await growth.getByRole("heading", { level: 3 }).scrollIntoViewIfNeeded();
  await expect(growth.getByRole("heading", { level: 3 })).toBeInViewport();
  await expect(growth.getByRole("row")).toHaveCount(1);
  await expect(row(wachs)).toContainText("Nächster Wechsel zur Ruhephase:");
  await expect(
    growth.getByText("Wähle im Pflegeprofil der Art einen Soll-Standort für die Wachstumsphase."),
  ).toBeVisible();
}

test.describe("US-PHA-01 Pflegephasen", () => {
  test("US-PHA-01 a new account sees the empty state with next action (P-09)", async ({
    page,
    account,
  }, info) => {
    await signIn(page, account);
    await openPhaseGrouping(page);
    await expect(page.getByRole("heading", { level: 2, name: "Pflegephasen" })).toBeVisible();
    await expect(page.getByText(/^Keine Pflanze hat eine Pflegephase\./)).toBeVisible();
    await axeReport(page, info, "carePhases-empty");
  });
});

test.describe("US-PHA-01 Pflegephasen mit Pflanzen", () => {
  test.use({ timezoneId: ZONE });

  test("US-PHA-01 the phase list shows each plant with its expected phase and target location; cuttings and archived plants are not listed", async ({
    page,
    account,
  }, info) => {
    // Three species are proposed, five plants are created and two profiles are edited, all in the UI: a phone needs
    // about a minute, more than the default test timeout of the config.
    test.setTimeout(120_000);
    // The server reads the system clock, so the windows are placed around today: a period from today-3 to today+3 holds
    // today in every run; a period from today+3 to today-3 never does (it crosses the new year for most dates).
    const today = localToday(ZONE);
    const ruhe = uniqueLatin("Ruhia");
    const wachs = uniqueLatin("Wachsia");
    const profil = uniqueLatin("Profilia");
    const dormancy = { from: monthDay(today, -3), until: monthDay(today, 3) };

    await signIn(page, account);
    await createLocation(page, "Fensterbank");
    await createLocation(page, "Keller");
    await proposeSpecies(page, ruhe, dormancy);
    await createPlant(page, { location: "Fensterbank" });
    await proposeSpecies(page, wachs, { from: monthDay(today, 3), until: monthDay(today, -3) });
    await createPlant(page, { location: "Fensterbank" });
    await proposeSpecies(page, profil);
    await createPlant(page, { location: "Keller" });
    // The target location per phase is chosen in the care profile of the species (US-BES-09, FR-PHA-02).
    await setProfile(page, ruhe, { target: "Keller" });
    await setProfile(page, profil, { target: "Keller", dormancy });
    await expectShortcutAsks(page, ruhe);

    // A cutting of the growth species and a plant of the first species that is archived again: neither is listed.
    await chooseSpecies(page, wachs);
    await createPlant(page, { location: "Fensterbank", marker: "Steckling", cutting: true });
    await chooseSpecies(page, ruhe);
    await createPlant(page, { location: "Fensterbank", marker: "alt" });
    // The row of a plant with its own name shows the name as its title and the species after it (US-QS-32, #2266).
    await archivePlant(page, `alt ${ruhe}`);

    await openPhaseGrouping(page);
    await expectPhases(page, info, { ruhe, profil, wachs });
  });
});
