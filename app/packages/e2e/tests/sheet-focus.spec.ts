import {
  expect,
  openFirstPlant,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../support/fixtures";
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
    const row = page.getByRole("list", { name: "Pflanzen" }).getByRole("link").first();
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
