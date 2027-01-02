import type { Page } from "@playwright/test";
import { check, expectFocusKept, pressHeld, SHOTS, writeGate } from "../support/display/write-look";
import {
  chooseSpecies,
  createLocation,
  expect,
  layerOf,
  localToday,
  openFirstPlant,
  openPlant,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../support/fixtures";
import { createPlant, newPlantAction, plantForm, saveNewPlant } from "../support/new-plant";
import { openTabStart } from "../support/tabs";

// US-QS-32, US-QS-07 (issue 1650): one rule for the focus and the pending state after a write, on the real API. The rule and
// how it is read stand in `support/display/write-look.ts`.

const ZONE = "Europe/Berlin";

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });

/** The calendar day two days before today in `ZONE`, as `YYYY-MM-DD`. */
function twoDaysAgo(): string {
  const day = new Date(localToday(ZONE).getTime() - 2 * 86_400_000);
  return [day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
}

test.use({ serviceWorkers: "block", timezoneId: ZONE });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "mobil", "one width is enough: the rule is the same on both");
  test.setTimeout(240_000);
  if (SHOTS) await page.setViewportSize({ width: 360, height: 640 });
});

test("US-QS-32 plant page: Gießen, Messung, Kennzeichen, archive and restore keep the focus and show one pending look", async ({
  page,
  account,
}) => {
  await signIn(page, account);
  await proposeSpecies(page, uniqueLatin("Echeveria"));
  await saveNewPlant(page);
  const gate = await writeGate(page);

  await openFirstPlant(page);
  await pressHeld(page, gate, { control: button(page, /^Gießen: /), what: "Gießen" });
  await check(button(page, /^Rückgängig: /)).toBeFocused();

  await button(page, /^Messen: /).click();
  const measure = page.getByRole("form", { name: "Messung erfassen" });
  await measure.getByLabel(/^Messwert/).fill("12,5");
  await pressHeld(page, gate, {
    control: button(page, "Messung sichern"),
    what: "Messung sichern",
  });
  await expect(page.getByRole("dialog", { name: "Messen" })).toHaveCount(0);
  await expectFocusKept(page, "Messung sichern");

  await button(page, /^Mehr/).click();
  await page.getByRole("menuitem", { name: "Kennzeichen ändern" }).click();
  await page.getByRole("form", { name: "Kennzeichen ändern" }).getByRole("textbox").fill("rot");
  await pressHeld(page, gate, {
    control: button(page, "Kennzeichen sichern"),
    what: "Kennzeichen sichern",
  });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectFocusKept(page, "Kennzeichen sichern");

  await button(page, /^Mehr/).click();
  await page.getByRole("menuitem", { name: "Pflanze archivieren" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sammlung" })).toBeVisible();
  await expectFocusKept(page, "Archivieren");

  await page.goto("/collection/archive");
  await page.locator("main ul a").first().click();
  await pressHeld(page, gate, {
    control: button(page, "Wiederherstellen"),
    what: "Wiederherstellen",
  });
  await expectFocusKept(page, "Wiederherstellen");
});

test("US-QS-32 watering list: only the tapped Gegossen looks pending, the other rows stay at rest", async ({
  page,
  account,
}) => {
  const caughtOn = twoDaysAgo();
  const latin = uniqueLatin("Giessia");
  await signIn(page, account);
  await createLocation(page, "Regal");
  await proposeSpecies(page, latin);
  await createPlant(page, { location: "Regal", marker: "Nord", caughtOn });
  await openPlant(page, "Nord");
  await page.getByRole("tab", { name: "Pflege" }).click();
  await page.getByRole("link", { name: "Pflegeprofil bearbeiten" }).click();
  await page.getByLabel(`Gießintervall Wachstumsphase für „${latin}“`).fill("1");
  const gate = await writeGate(page);
  await pressHeld(page, gate, {
    control: button(page, `Sichern: ${latin}`),
    what: "Pflegeprofil sichern",
  });
  await expect(page.getByText(`Pflegeprofil für „${latin}“ gesichert.`)).toBeVisible();
  await expectFocusKept(page, "Pflegeprofil sichern");
  await page.getByRole("button", { name: `Zurück zu ${latin}` }).click();
  await chooseSpecies(page, latin);
  await createPlant(page, { location: "Regal", marker: "Ost", caughtOn });

  await openTabStart(page, "Heute");
  await page.getByRole("link", { name: /Gießen$/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Gießen" })).toBeVisible();
  const rows = button(page, /^Gießen eintragen bei/);
  await expect(rows).toHaveCount(2);
  await pressHeld(page, gate, {
    control: rows.first(),
    what: "Gießen eintragen",
    others: [rows.nth(1), button(page, /^Alle 2 eintragen/)],
  });
  await expectFocusKept(page, "Gießen eintragen");

  // The round check of an open treatment on the care tab of a plant shows the same look.
  await openPlant(page, "Nord");
  await page.getByRole("tab", { name: "Pflege" }).click();
  await button(page, "Behandlung planen").first().click();
  const plan = page.getByRole("form", { name: /Behandlung planen/ });
  await plan.getByLabel(/^Grund/).fill("Wollläuse");
  await pressHeld(page, gate, {
    control: button(page, "Behandlung sichern"),
    what: "Behandlung sichern",
  });
  await expectFocusKept(page, "Behandlung sichern");
  const done = button(page, /als erledigt abhaken$/).first();
  await pressHeld(page, gate, { control: done, what: "Abhaken" });
  await expectFocusKept(page, "Abhaken");
});

test("US-QS-32 a select and a switch show the spinner beside the control and keep the focus", async ({
  page,
  account,
}) => {
  await signIn(page, account);
  const gate = await writeGate(page);

  await page.goto("/account/settings/style");
  const style = page.getByRole("combobox", { name: "Wie nutzt du die App?" });
  const other = (await style.inputValue()) === "many" ? "few" : "many";
  await pressHeld(page, gate, {
    control: style,
    what: "Stil",
    act: () => style.selectOption(other),
  });
  await expectFocusKept(page, "Stil");

  await page.goto("/account/settings");
  const calm = page.getByRole("switch", { name: /^Ruhemodus/ });
  await pressHeld(page, gate, { control: calm, what: "Ruhemodus" });
  await expectFocusKept(page, "Ruhemodus");
});

test("US-QS-32 layers: an invitation link, a wish and a refused plant keep the focus off the body", async ({
  page,
  account,
}) => {
  await signIn(page, account);
  const latin = uniqueLatin("Haworthia");
  await proposeSpecies(page, latin);
  await saveNewPlant(page);

  await chooseSpecies(page, latin);
  await expect(plantForm(page)).toBeVisible();
  await newPlantAction(page).click();
  await expect(layerOf(page, "Pflanze")).toBeVisible();
  await expectFocusKept(page, "refused plant");
  await page.keyboard.press("Escape");

  const gate = await writeGate(page);
  await page.goto("/unlock/friends");
  await pressHeld(page, gate, {
    control: button(page, "Jetzt freischalten"),
    what: "Jetzt freischalten",
  });
  await expect(page).toHaveURL((url) => url.pathname === "/friends");
  await expectFocusKept(page, "Jetzt freischalten");

  await page.goto("/friends?sheet=add");
  await pressHeld(page, gate, { control: button(page, "Link erstellen"), what: "Link erstellen" });
  await expect(page.getByText("Link und Code siehst du nur jetzt.")).toBeVisible();
  await expectFocusKept(page, "Link erstellen");

  await page.goto("/collection?view=wishlist&sheet=new-wish");
  await page.getByLabel("Art suchen").fill("Lithops");
  await button(page, "Als eigenen Wunsch übernehmen").click();
  await pressHeld(page, gate, { control: button(page, "Wunsch sichern"), what: "Wunsch sichern" });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectFocusKept(page, "Wunsch sichern");
});
