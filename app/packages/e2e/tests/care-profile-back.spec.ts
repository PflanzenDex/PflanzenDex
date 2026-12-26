import {
  behind,
  discard,
  expectBackAsks,
  field,
  keep,
  openPlantCarePage,
  openSpeciesCarePage,
  PAGES,
  question,
} from "../support/care-profile";
import { expect, signIn, test } from "../support/fixtures";
import { addressOf, expectAddress } from "../support/species-page";

// SG-FORM-06, US-QS-32, US-BES-09, P-10 (issue 3276): the system's Back (gesture, back key, browser button: page.goBack())
// on both pages "Mein Pflegeprofil", of a species and of a plant, with changed input. Real browser, real history: the
// keeper gets to the page by taps, as on the phone, and by a direct link and a reload.

for (const { of, open } of PAGES) {
  test.describe(`US-QS-32 · SG-FORM-06 the care profile page of ${of} and the system's Back`, () => {
    test("US-QS-32 · SG-FORM-06 · US-BES-09 asks with changed input, keeps it on staying, leaves on discard", async ({
      page,
      account,
    }) => {
      test.setTimeout(150_000);
      await signIn(page, account);
      const opened = await open(page);
      const at = addressOf(page);
      await field(page).fill("Nicht zu nass");

      await expectBackAsks(page, at, "Nicht zu nass");
      // Another Back while the question is open leaves nothing either.
      await expectBackAsks(page, at, "Nicht zu nass");
      await keep(page);
      await expect(question(page)).toBeHidden();
      await expect(field(page)).toHaveValue("Nicht zu nass");
      await expectAddress(page, at);

      // The question again, and this time the input goes: Back leads to the page before.
      await expectBackAsks(page, at, "Nicht zu nass");
      await discard(page);
      await expectAddress(page, opened.below);
      await expect(field(page)).toBeHidden();

      // A second Back works as usual.
      await page.goBack();
      await expect.poll(() => new URL(page.url()).pathname).toBe(opened.further);
      await expect(question(page)).toBeHidden();
    });

    test("US-QS-32 · SG-FORM-06 leaves at once without a change, and asks after a reload and a direct link", async ({
      page,
      account,
    }) => {
      test.setTimeout(150_000);
      await signIn(page, account);
      const opened = await open(page);
      const at = addressOf(page);

      await page.goBack();
      await expectAddress(page, opened.below);
      await expect(question(page)).toBeHidden();
      await expect(field(page)).toBeHidden();

      // A reload keeps the entries below the page.
      await page.goForward();
      await expect(field(page)).toBeVisible();
      await page.reload();
      await field(page).fill("Nach Reload");
      await expectBackAsks(page, at, "Nach Reload");
      await discard(page);
      await expectAddress(page, opened.below);

      // A direct link has no entry of the app below the page.
      await page.goto(at);
      await field(page).fill("Direkt");
      await expectBackAsks(page, at, "Direkt");
      await discard(page);
      await expectAddress(page, opened.below);
    });
  });
}

for (const { of, open } of PAGES) {
  test.describe(`US-QS-32 · SG-FORM-06 the care profile page of ${of} and more than one Back`, () => {
    test("US-QS-32 · SG-FORM-06 two Backs at once, and a Back with an entry ahead, ask and keep the input", async ({
      page,
      account,
    }) => {
      test.setTimeout(150_000);
      await signIn(page, account);
      const opened = await open(page);
      const at = addressOf(page);
      await field(page).fill("Zweimal");

      await page.evaluate(() => {
        history.back();
        history.back();
      });
      await expect(question(page)).toBeVisible();
      await expectAddress(page, at);
      await expect(behind(page)).toHaveValue("Zweimal");
      await keep(page);
      await expect(question(page)).toBeHidden();
      await expectBackAsks(page, at, "Zweimal");
      await discard(page);
      await expectAddress(page, opened.below);

      // No page leads on from this one, so the test puts an entry ahead of it itself.
      await page.goForward();
      await expect(field(page)).toBeVisible();
      await page.evaluate(() => {
        const state = history.state as { idx: number };
        history.pushState({ ...state, idx: state.idx + 1, key: "ahead" }, "", "/collection");
        history.back();
      });
      await expectAddress(page, at);
      await field(page).fill("Mit Vorwärts");
      await expectBackAsks(page, at, "Mit Vorwärts");
      await keep(page);
      await expect(question(page)).toBeHidden();

      // Forward asks too, and Back still does after it.
      await page.goForward();
      await expect(question(page)).toBeVisible();
      await expectAddress(page, at);
      await expect(behind(page)).toHaveValue("Mit Vorwärts");
      await keep(page);
      await expect(question(page)).toBeHidden();
      await expectBackAsks(page, at, "Mit Vorwärts");
      await discard(page);
      await expectAddress(page, opened.below);
    });
  });
}

test.describe("US-QS-32 Q-98 an old address of a care profile opens the page", () => {
  test("US-QS-32 Q-98 ?sheet=care of a species and ?sheet=profil-<id> of a plant open the page", async ({
    page,
    account,
  }) => {
    test.setTimeout(150_000);
    await signIn(page, account);
    const species = await openSpeciesCarePage(page);
    const speciesPath = new URL(species.below, "http://app.test").pathname;
    await page.goto(`${speciesPath}?sheet=care`);
    await expect(field(page)).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe("care-profile");

    await openPlantCarePage(page);
    const plantPath = new URL(page.url()).pathname;
    const id = plantPath.split("/").at(-1) ?? "";
    await page.goto(`${plantPath}?sheet=profil-${id}`);
    await expect(field(page)).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe("care-profile");
  });
});
