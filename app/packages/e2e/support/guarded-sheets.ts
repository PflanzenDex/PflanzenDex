import type { Page } from "@playwright/test";
import type { TestAccount } from "./account";
import { expect, openFirstPlant, proposeSpecies, signIn, uniqueLatin } from "./fixtures";
import { saveNewPlant } from "./new-plant";

/** A new plant of its own, with its page open. */
async function openNewPlant(page: Page, account: TestAccount): Promise<void> {
  await signIn(page, account);
  await proposeSpecies(page, uniqueLatin("Echeveria"));
  await saveNewPlant(page);
  await openFirstPlant(page);
}

/** A new plant's tab "Pflege" with the sheet "Topf erfassen" open; its required field "Name" has the focus. */
export async function openPotSheet(page: Page, account: TestAccount) {
  await openNewPlant(page, account);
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

/** A new plant's leaves with the sheet "Neues Blatt festhalten" open: a sheet over the page that is no layer. */
export async function openLeafSheet(page: Page, account: TestAccount) {
  await openNewPlant(page, account);
  await page.getByRole("tab", { name: "Verlauf" }).click();
  await page.getByRole("button", { name: "Blätter" }).click();
  const opener = page.getByRole("button", { name: "Mit Details" });
  const sheet = page.getByRole("dialog", { name: "Neues Blatt festhalten" });
  await opener.click();
  return { opener, sheet };
}
