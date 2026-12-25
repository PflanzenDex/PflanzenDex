import type { Page } from "@playwright/test";
import { brokenWords, openView, signInToApp } from "../../../support/display/display";
import { expect, test } from "../../../support/fixtures";
import { specimenByKeyboard } from "../keyboard/keyboard";
import { deferredOn } from "../../../support/deferred";

// Every check of this file sets 200 % text. The owner decided on 2026-12-25 that 200 % text is not checked in any pull request
// or nightly job (US-QG-02): the tests run only with E2E_DEFERRED=text-200. The 360 px layout stays in the one-screen gate.

// Every test here opens views or the Sammlung: more than the default minute.
test.describe.configure({ timeout: 180_000 });

/** The first plant gets a last measurement "Vergeilt/dünn", so its tile shows the state that needs attention (US-QS-32). */
async function etiolatedMeasurement(page: Page): Promise<void> {
  await page.getByRole("grid", { name: "Pflanzen" }).getByRole("link").first().click();
  await page.getByRole("button", { name: /^Messen: / }).click();
  await expect(page.getByRole("dialog", { name: "Messen" })).toBeVisible();
  const form = page.getByRole("form", { name: "Messung erfassen" });
  await form.getByLabel(/^Messwert/).fill("12,5");
  await form.getByLabel("Qualität").selectOption("etiolated");
  await page.getByRole("button", { name: "Messung sichern" }).click();
  // The form clears once the measurement is stored; the saved result is not waited for here (a growth note takes the
  // one polite region after a save, see the measure spec).
  await expect(form.getByLabel(/^Messwert/)).toHaveValue("");
  // "Messen" stays open after the save (FX-38) and the plant's page lies below it: leave the sheet, then the page (FX-41.2).
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page.getByRole("tab", { name: "Überblick", selected: true })).toBeVisible();
  await page.getByRole("button", { name: "Zurück zur Sammlung" }).click();
  await expect(page.getByRole("heading", { name: "Sammlung" })).toBeVisible();
}

// FR-BES-23 (issue 1414): the tile of a plant in the Sammlung at 360 px and 200 % text. At that width the picture and the
// text stack (`@max-[7.5rem]` in plant-tile.tsx), so the state keeps the full width of the tile. Without the stacking the
// picture and the text share one row, the text column gets no room and the state mark is cut off. Nothing overflows the
// window then, so the one-screen metrics stay green (they never see it). 200 % text is set the way the one-screen gate
// sets it (`html { font-size: 200% }`).
test.describe("FR-BES-23 Sammlung tiles at 200 % text", () => {
  test.skip(!deferredOn("text-200"), "200 % text is deferred: run it with E2E_DEFERRED=text-200");
  test("FR-BES-23 the state of a tile stays visible inside its tile at 360 px and 200 % text", async ({
    page,
    account,
  }, info) => {
    test.skip(
      info.project.name !== "mobil",
      "a phone width: the desktop project is not sized for 360 px",
    );
    test.setTimeout(120_000);
    await signInToApp(page, account);
    await specimenByKeyboard(page, "Aloe vera");
    await etiolatedMeasurement(page);

    await page.setViewportSize({ width: 360, height: 640 });
    await page.addStyleTag({ content: "html { font-size: 200% !important; }" });

    const tile = page.getByRole("grid", { name: "Pflanzen" }).getByRole("link").first();
    await expect(tile).toBeVisible();
    // The state leads the meta line of the row (US-QS-32, #2266); a plant without an attention state shows none.
    const state = tile.getByText("Vergeilt/dünn", { exact: true });
    await expect(state).toBeVisible();

    // The state lies inside the tile, left and right: its word is not cut off by the edge of the tile.
    const tileBox = await tile.boundingBox();
    const stateBox = await state.boundingBox();
    if (!tileBox || !stateBox) throw new Error("the tile or its state has no box");
    expect(stateBox.x).toBeGreaterThanOrEqual(tileBox.x);
    expect(stateBox.x + stateBox.width).toBeLessThanOrEqual(tileBox.x + tileBox.width);
  });
});

/** The page title the top bar shows; the row of a page that is hidden while the next one loads is hidden too (issue 3160). */
const BAR_TITLE = "[data-app-bar-slot] h1:not([data-route-fallback], [hidden] *)";

// US-QS-32 (issue 2231): at 200 % text a bar title never breaks inside a word, an action wraps under it instead (issue 1315: "Samm-lung").
test.describe("US-QS-32 bar titles at 200 % text", () => {
  test.skip(!deferredOn("text-200"), "200 % text is deferred: run it with E2E_DEFERRED=text-200");
  // The start pages of the tabs show their large title in the content: `large-title.spec.ts` checks them at 200 % text.
  for (const view of ["/friends/exchange", "/friends/match"]) {
    test(`US-QS-32 the bar title of ${view} keeps every word whole at 360 to 412 px and 200 % text (issue 2231)`, async ({
      page,
      account,
    }, info) => {
      test.skip(info.project.name !== "mobil", "the top bar shows below md, a phone width");
      await signInToApp(page, account);
      await openView(page, view);
      // A fresh account has the exchange locked (US-ONB-05): unlock it, so the page and its bar title show.
      const unlock = page.getByRole("button", { name: "Jetzt freischalten" });
      if (await unlock.isVisible()) await unlock.click();
      // The lock page stands at the same address: its title is not the one to measure (issue 3160).
      await expect(unlock).toBeHidden();
      await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
      await expect(page.locator(BAR_TITLE)).toBeVisible();
      // The break showed from 393 px (iPhone 16), where a syllable and the action fit one row and the word did not.
      for (const width of [360, 393, 412]) {
        await page.setViewportSize({ width, height: 800 });
        expect(await brokenWords(page.locator(BAR_TITLE)), `${view} at ${width} px`).toEqual([]);
      }
    });
  }
});
