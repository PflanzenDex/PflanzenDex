import {
  expect,
  openFirstPlant,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../support/fixtures";
import { saveNewPlant } from "../support/new-plant";
import { hasWorker, networkOf, NOT_BUILT, workerHoldsTheShell } from "../support/offline-worker";

// US-QS-30 (issue 3317) · What was never opened opens without network, and what needs the network waits for it. The name
// ends in `offline-shell.spec.ts`, so the spec runs in that project, against the production build with its worker.

// A small phone (P-11): the project's own device is a desktop.
test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });

test.describe("US-QS-30 what needs the network or was never opened, without network", () => {
  test("US-QS-30 'Messen' opens without network although it was never opened before", async ({
    page,
    context,
    account,
  }) => {
    test.skip(!(await hasWorker(page)), NOT_BUILT);
    await signIn(page, account);
    await workerHoldsTheShell(page);
    await proposeSpecies(page, uniqueLatin("Echeveria"));
    await saveNewPlant(page);
    await openFirstPlant(page);

    await context.setOffline(true);
    await expect.poll(() => networkOf(page)).toBe("offline");
    await page.getByRole("button", { name: /^Messen: / }).click();
    // The sheet opens; its measurements were never loaded, and it says so.
    const sheet = page.getByRole("dialog", { name: "Messen" });
    await expect(sheet.getByText("Diese Ansicht ist noch nicht geladen")).toBeVisible();
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.screenshot({
        path: `/tmp/claude-10000/s/550936195285/scratchpad/3317/measure-${colorScheme}.png`,
      });
    }
  });

  test("US-QS-30 'Vorschau ansehen' of the import waits for the network and keeps the file", async ({
    page,
    context,
    account,
  }) => {
    test.skip(!(await hasWorker(page)), NOT_BUILT);
    await signIn(page, account);
    await workerHoldsTheShell(page);
    await page.goto("/collection/import");
    const review = page.getByRole("button", { name: "Vorschau ansehen" });
    await page.locator('input[type="file"]').setInputFiles({
      name: "pflanzen.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("Art;Kennzeichen\nEcheveria elegans;Rosette\n"),
    });
    await expect(review).toBeEnabled();

    await context.setOffline(true);
    await expect.poll(() => networkOf(page)).toBe("offline");
    await expect(review).toHaveAttribute("aria-disabled", "true");
    await expect(review).toHaveAccessibleDescription(/Das geht erst wieder mit Verbindung/);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await review.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `/tmp/claude-10000/s/550936195285/scratchpad/3317/import-${colorScheme}.png`,
      });
    }
    // A forced press: Playwright would otherwise wait for a control that is not `aria-disabled`.
    await review.click({ force: true });
    await expect(page.getByRole("heading", { name: "Vorschau", exact: true })).toHaveCount(0);

    await context.setOffline(false);
    await review.click();
    await expect(page.getByRole("heading", { name: "Vorschau", exact: true })).toBeVisible();
  });
});
