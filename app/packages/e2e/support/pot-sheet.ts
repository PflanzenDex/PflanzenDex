import type { Page } from "@playwright/test";
import type { TestAccount } from "./account";
import { expect, openFirstPlant, proposeSpecies, signIn, uniqueLatin } from "./fixtures";
import { saveNewPlant } from "./new-plant";

/** A new plant's tab "Pflege" with the sheet "Topf erfassen" open; its required field "Name" has the focus. */
export async function openPotSheet(page: Page, account: TestAccount) {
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
