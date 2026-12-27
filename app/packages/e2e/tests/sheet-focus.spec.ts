import {
  expect,
  openFirstPlant,
  proposeSpecies,
  signIn,
  signInAtLight,
  test,
  uniqueLatin,
} from "../support/fixtures";
import type { TestAccount } from "../support/account";
import type { Page } from "@playwright/test";
import { cancelNewPlant, plantForm, saveNewPlant } from "../support/new-plant";

// US-QS-32 (SG-SHEET-07, SG-FORM-06, WCAG 2.4.3; a11y audit of PR #2799, F1 to F3): where the focus is after the question
// "Eingabe verwerfen?", after the close of the plant layer, and when the long form of "Pflanze anlegen" comes in. Real browser,
// real API. The a11y gate does not look at the focus after a change of layer, so these steps are the check.

test.describe("US-QS-32 the focus stays in the app after a sheet is left or its question is answered", () => {
  test("US-QS-32 · WCAG 2.4.3 Weiter bearbeiten and Escape on the question return the focus into the form sheet, and the way back from the plant's page returns it to its row", async ({
    page,
    account,
  }) => {
    test.setTimeout(120_000);
    await signIn(page, account);
    await proposeSpecies(page, uniqueLatin("Echeveria"));
    await saveNewPlant(page);
    const row = page.getByRole("grid", { name: "Pflanzen" }).getByRole("link").first();
    await openFirstPlant(page);
    await page.getByRole("button", { name: /^Messen: / }).click();
    const sheet = page.getByRole("dialog", { name: "Messen" });
    await sheet.getByLabel(/^Messwert/).fill("12,5");
    const question = page.getByRole("dialog", { name: "Eingabe verwerfen?" });
    // "Weiter bearbeiten": the focus is on a control of the sheet again, not on the page.
    await page.keyboard.press("Escape");
    await question.getByRole("button", { name: "Weiter bearbeiten" }).click();
    await expect(sheet.locator(":focus")).toHaveCount(1);
    // Escape on the question keeps the input too, with the focus in the sheet.
    await page.keyboard.press("Escape");
    await expect(question).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(question).toBeHidden();
    await expect(sheet.locator(":focus")).toHaveCount(1);
    // Leave: discard, and the plant's page is back; its chevron returns the focus to the row that opened it.
    await page.keyboard.press("Escape");
    await question.getByRole("button", { name: "Eingabe verwerfen" }).click();
    await expect(page.getByRole("tab", { name: "Überblick", selected: true })).toBeVisible();
    await page.getByRole("button", { name: "Zurück zur Sammlung" }).click();
    await expect(page.getByRole("tab", { name: "Überblick" })).toBeHidden();
    await expect(row).toBeFocused();
  });

  test("US-QS-32 · SG-SHEET-07 the long form of Pflanze anlegen is for new input: its first field takes the focus when it comes in", async ({
    page,
    account,
  }) => {
    test.setTimeout(120_000);
    await signIn(page, account);
    await proposeSpecies(page, uniqueLatin("Echeveria"));
    await expect(plantForm(page).getByLabel(/^Kennzeichen/)).toBeFocused();
    await cancelNewPlant(page);
  });
});

// US-QS-15 (issue 3336): the pot sheet opens with the focus in its empty required field "Name". A press on "Abbrechen" blurred
// that field first, the error line came in, the bottom sheet grew by its height and moved the button from under the pointer, so
// the press was lost. Real browser: jsdom lays nothing out.
test.describe("US-QS-15 the first press on a button of a sheet counts while an empty required field has the focus", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

  async function openPotSheet(page: Page, account: TestAccount) {
    await signIn(page, account);
    await proposeSpecies(page, uniqueLatin("Echeveria"));
    await saveNewPlant(page);
    await openFirstPlant(page);
    await page.getByRole("tab", { name: "Pflege" }).click();
    const opener = page.getByRole("button", { name: "Topf erfassen" });
    const sheet = page.getByRole("dialog", { name: "Topf erfassen" });
    const open = async () => {
      await opener.click();
      await expect(sheet.getByLabel("Name")).toBeFocused();
    };
    await open();
    return { open, opener, sheet };
  }

  test("US-QS-15 · SG-SHEET-04 the first tap and the first click on Abbrechen close the pot sheet", async ({
    page,
    account,
  }) => {
    test.setTimeout(120_000);
    const { open, opener, sheet } = await openPotSheet(page, account);
    await sheet.getByRole("button", { name: "Abbrechen" }).tap();
    await expect(sheet).toBeHidden();
    await expect(opener).toBeFocused();
    // A reload drops what the sheet keeps of the form, so the click starts from the same state as the tap.
    await page.reload();
    await open();
    await sheet.getByRole("button", { name: "Abbrechen" }).click();
    await expect(sheet).toBeHidden();
  });

  test("US-QS-15 · US-QS-10 the error comes when the keeper moves on to another field or tries to save", async ({
    page,
    account,
  }) => {
    test.setTimeout(120_000);
    const { open, sheet } = await openPotSheet(page, account);
    const error = sheet.getByText("Gib einen Namen ein.");
    // A reload with the sheet closed drops what the sheet keeps of the form (the address would open it again).
    const fresh = async () => {
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
      await page.reload();
      await open();
    };
    await expect(error).toBeHidden();
    await sheet.getByLabel(/^Durchmesser/).tap();
    await expect(error).toBeVisible();
    await fresh();
    await page.keyboard.press("Tab");
    await expect(error).toBeVisible();
    await fresh();
    await sheet.getByRole("button", { name: "Topf sichern" }).tap();
    await expect(error).toBeVisible();
    await expect(sheet.getByLabel("Name")).toBeFocused();
  });
});

// US-QS-32 (issue 3349): "Abbrechen" of the zone and location sheets closed them over typed input, without the question. Real
// browser at phone width, the field still focused: the first tap on the bar asks (the field keeps the focus, issue 3336).
test.describe("US-QS-32 · SG-FORM-06 Abbrechen asks before typed input is dropped", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

  test("US-QS-32 · SG-FORM-06 the first tap on Abbrechen in the new zone sheet asks; Weiter bearbeiten keeps the name, Eingabe verwerfen closes", async ({
    page,
    account,
  }) => {
    test.setTimeout(120_000);
    await signInAtLight(page, account);
    await page.getByRole("button", { name: "Neue Lichtzone" }).click();
    const sheet = page.getByRole("dialog", { name: "Lichtzone" });
    const name = sheet.getByLabel("Name");
    await name.fill("Fensterbank");
    await sheet.getByRole("button", { name: "Abbrechen" }).tap();
    const question = page.getByRole("dialog", { name: "Eingabe verwerfen?" });
    await question.getByRole("button", { name: "Weiter bearbeiten" }).tap();
    await expect(name).toHaveValue("Fensterbank");
    await expect(sheet.locator(":focus")).toHaveCount(1);
    await sheet.getByRole("button", { name: "Abbrechen" }).tap();
    await question.getByRole("button", { name: "Eingabe verwerfen" }).tap();
    await expect(sheet).toBeHidden();
  });
});
