import type { Page } from "@playwright/test";

// The archive writes of the device-check flows (US-QS-32, US-BES-07): the demo seed has no archived plant of Ben (test2), so a
// flow archives the first plant of the list itself and restores it again. A restore clears the reason too (the database keeps
// a reason only while a plant is archived), so the cycle leaves the account as it was.

/** Archives the first plant of the list from its page ("Mehr", "Pflanze archivieren") and waits until the write is done. */
export async function archiveFirstPlant(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/collection?view=plants`);
  const plant = page.locator('a[href^="/collection/plant/"]').first();
  await plant.waitFor({ timeout: 15_000 });
  await plant.click();
  await page.getByRole("button", { name: "Mehr", exact: true }).click();
  await page.getByRole("menuitem", { name: "Pflanze archivieren", exact: true }).click();
  // The write is done when the list holds the row "„Name“ archiviert · Rückgängig"; a load before that aborts the request.
  await page.getByText("archiviert").first().waitFor({ timeout: 15_000 });
}
