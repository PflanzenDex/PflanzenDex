import type { Locator, Page } from "@playwright/test";
import {
  expect,
  layerOf,
  openFirstPlant,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../../../support/fixtures";
import { newPlantAction, plantForm, saveNewPlant } from "../../../support/new-plant";

// US-QS-03 (issue 2405): a key conflict names what is saved, and its controls "Änderung sichern" and "Hinweis schließen" fit the
// phone at 360 px. The conflict is made for real against the API: the first write reaches the server and is stored, but the page
// gets no answer for it while the browser stays online, so the write is not buffered offline (US-QS-10). The keeper changes the
// value and saves again under the same key, and the server answers with the saved result. A 39-character marker makes the name
// in the banner long, and a word of it has no space to break at.

const WIDTH = 360;
const FIRST_MARKER = "Fensterbank-Suedseite-Topf-mit-Rand-A1";
const SECOND_MARKER = "Fensterbank-Suedseite-Topf-mit-Rand-B2";

type Box = { x: number; y: number; width: number; height: number };

async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (!box) throw new Error("the element has no box: it is not shown");
  return box;
}

/** Whether a box lies inside another (0.5 px for the rounding of a box). */
const inside = (box: Box, outer: Box): boolean =>
  box.x >= outer.x - 0.5 &&
  box.y >= outer.y - 0.5 &&
  box.x + box.width <= outer.x + outer.width + 0.5 &&
  box.y + box.height <= outer.y + outer.height + 0.5;

/**
 * Makes the first write of the matching requests lose its answer (US-QS-03): the request goes to the API and is stored, then the
 * page gets a failed request instead of the answer. Only the first one is lost; the later saves go through.
 */
async function loseFirstAnswer(page: Page, matches: (url: URL) => boolean): Promise<void> {
  let lost = false;
  await page.route(matches, async (route) => {
    if (lost || route.request().method() !== "POST") return route.continue();
    lost = true;
    await route.fetch();
    await route.abort("failed");
  });
}

/** What in the banner is cut off or sticks out of it: a box or a text that is wider or taller than its own box, or outside the banner. */
function cutOffs(banner: Locator): Promise<string[]> {
  return banner.evaluate((root) => {
    const frame = root.getBoundingClientRect();
    return [root, ...Array.from(root.querySelectorAll("*"))].flatMap((el) => {
      const r = el.getBoundingClientRect();
      const name = `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 30)}"`;
      const found: string[] = [];
      if (r.left < frame.left - 0.5 || r.right > frame.right + 0.5)
        found.push(`sticks out of the banner: ${name}`);
      if (el.scrollWidth > el.clientWidth + 1) found.push(`wider than its box: ${name}`);
      if (el.scrollHeight > el.clientHeight + 1) found.push(`taller than its box: ${name}`);
      return found;
    });
  });
}

/**
 * The banner of a key conflict on a 360 px phone (US-QS-03). It stands whole in the viewport and nothing in it is cut off. Its
 * two controls stand whole inside it and in the viewport, and take a tap: a trial click checks that a control is enabled and
 * receives the pointer, without clicking it. The page does not scroll sideways.
 */
async function expectKeyConflictFits(page: Page, banner: Locator): Promise<void> {
  await expect(banner).toBeVisible();
  // The banner takes the focus when it shows (RefusalAlert): the keeper's view scrolls it into place, so the check starts there.
  await banner.scrollIntoViewIfNeeded();
  const viewport = { x: 0, y: 0, width: WIDTH, height: page.viewportSize()?.height ?? 0 };
  const frame = await boxOf(banner);
  expect(inside(frame, viewport), "the banner stands whole in the viewport").toBe(true);
  for (const name of ["Änderung sichern", "Hinweis schließen"]) {
    const control = banner.getByRole("button", { name, exact: true });
    await expect(control).toBeVisible();
    const box = await boxOf(control);
    expect(inside(box, frame), `"${name}" stands whole in the banner`).toBe(true);
    expect(inside(box, viewport), `"${name}" stands whole in the viewport`).toBe(true);
    await control.click({ trial: true });
  }
  expect(await cutOffs(banner), "nothing in the banner is cut off").toEqual([]);
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways, "the page does not scroll sideways").toBeLessThanOrEqual(0);
}

test.describe("US-QS-03 a key conflict names the saved result and fits 360 px", () => {
  test.use({ viewport: { width: WIDTH, height: 740 } });

  test("US-QS-03 · P-10 a key conflict of a plant create names the saved plant, and its controls fit 360 px", async ({
    page,
    account,
  }, info) => {
    test.skip(
      info.project.name !== "mobil",
      "a phone width: the desktop project is not sized for 360 px",
    );
    // The create runs two saves and a dev-server page load: measured 44 s, so the 60 s default leaves no margin.
    test.setTimeout(120_000);
    await signIn(page, account);
    // The create sheet "Pflanze" opens with the proposed species; its action "Anlegen" sits in the sheet's bar.
    const species = uniqueLatin("Monstera");
    await proposeSpecies(page, species);
    const form = plantForm(page);
    await loseFirstAnswer(page, (url) => url.pathname.endsWith("/specimens"));
    await form.getByLabel(/^Kennzeichen/).fill(FIRST_MARKER);
    await newPlantAction(page).click();
    // The lost answer shows as a failed request; the keeper's form stays as it was.
    await expect(layerOf(page, "Pflanze").getByRole("alert")).toBeVisible();
    // The same key meets the saved plant: the marker changed, so the server answers with the plant it saved under the key.
    await form.getByLabel(/^Kennzeichen/).fill(SECOND_MARKER);
    await newPlantAction(page).click();
    const banner = layerOf(page, "Pflanze")
      .getByRole("alert")
      .filter({ hasText: "Gesichert ist:" });
    await expect(banner).toContainText(`Gesichert ist: ${species}`);
    await expect(banner).toContainText(`${FIRST_MARKER}. Deine Änderung ist noch nicht gesichert.`);
    await expectKeyConflictFits(page, banner);
  });

  test("US-QS-03 · P-10 a key conflict of a measurement names the saved value, and its controls fit 360 px", async ({
    page,
    account,
  }, info) => {
    test.skip(
      info.project.name !== "mobil",
      "a phone width: the desktop project is not sized for 360 px",
    );
    await signIn(page, account);
    await proposeSpecies(page, uniqueLatin("Echeveria"));
    await saveNewPlant(page);
    await openFirstPlant(page);
    await page.getByRole("button", { name: /^Messen: / }).click();
    const sheet = page.getByRole("dialog", { name: "Messen" });
    await expect(sheet).toBeVisible();
    const form = page.getByRole("form", { name: "Messung erfassen" });
    await loseFirstAnswer(page, (url) => /\/specimens\/[^/]+\/measurements$/.test(url.pathname));
    await form.getByLabel(/^Messwert/).fill("12,5");
    await page.getByRole("button", { name: "Messung sichern" }).click();
    await expect(sheet.getByRole("alert")).toBeVisible();
    await form.getByLabel(/^Messwert/).fill("13");
    await page.getByRole("button", { name: "Messung sichern" }).click();
    const banner = sheet.getByRole("alert").filter({ hasText: "Gesichert ist:" });
    // Value and unit are joined by a non-breaking space; `\s` matches it.
    await expect(banner).toContainText(/Gesichert ist: 12,5\scm am \d\d\.\d\d\.\d{4}\./);
    await expectKeyConflictFits(page, banner);
  });
});
