import type { Locator, Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { boolCheck, focusCheck, toastCheck } from "../../check";
import { focusOf, shownWithin, toastCountOf } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";
import { markOnPlantPage, markerShownCheck, tried } from "../../plant/steps";
import { layerOf } from "../../../fixtures";
import { newPlantAction } from "../../../new-plant";

// US-QS-32, issue 1951, issue 1978 (PR #2839): the create sheet "Pflanze" has two steps. Step 1 is the species search: a tap
// on a suggestion is the choice and goes on, with no action of its own. Step 2 "Pflanze sichern" holds the place and the disclosure
// "Mehr Angaben", and its one action "Anlegen" sits in the top bar of the sheet. A save closes the sheet and the new plant page shows
// above the list (SG-SHEET-09).
// The marker "DC <code>" of the new plant: the field "Kennzeichen" is on step 2 only for a species the account already owns
// (MarkerSection). The flow uses Dieffenbachia seguine, which Ben (test2) does not own: the first plant of it has no marker, and the
// flow gives it the marker on its own page ("Mehr" → "Kennzeichen ändern") after the save. A later cell of the same run finds that
// plant as an owned one: the field shows on step 2 and takes the marker there. The cells of a run share Ben's account and run in
// parallel, so the flow holds a lock for its whole run (oneAtATime): no cell sees another cell's plant without its marker. The seed
// resets the plants of the marker "DC …" before each run (api/perf demo-seed, resetDeviceCheckRows), so the flow can repeat.

const SPECIES_QUERY = "Dieffenbachia seguine";
const SHORT_MS = 10_000;
const LONG_MS = 20_000;

/** Step 2 filled: "marked" when the marker field is on the step, "unmarked" when not, "stop" when a control is missing. */
type StepTwo = "marked" | "unmarked" | "stop";

/** Step 1: types the species and takes the first suggestion; reports whether the search offered one. */
async function chooseFirstHit(page: Page): Promise<boolean> {
  const typed = await tried(() =>
    page.getByLabel("Art", { exact: true }).fill(SPECIES_QUERY, { timeout: SHORT_MS }),
  );
  if (!typed) return false;
  // The suggestions of step 1 are a list of rows named "Treffer", each one a button.
  const hits = page.getByRole("list", { name: "Treffer", exact: true }).getByRole("button");
  const shown = await hits
    .first()
    .waitFor({ timeout: LONG_MS })
    .then(() => true)
    .catch(() => false);
  if (shown) await hits.first().click({ timeout: SHORT_MS });
  return shown;
}

/** Whether the native `details` of "Mehr Angaben" is open; a group that is not there is closed. */
async function disclosureOpen(sheet: Locator): Promise<boolean> {
  const group = sheet.locator("details").filter({ hasText: "Mehr Angaben" }).first();
  const found = await tried(() => group.waitFor({ timeout: SHORT_MS }));
  if (!found) return false;
  return group.evaluate((el) => (el as HTMLDetailsElement).open).catch(() => false);
}

/** Opens the disclosure "Mehr Angaben" and says what was missing when it did not open. */
async function openMoreFields(ctx: FlowContext, sheet: Locator): Promise<boolean> {
  const clicked = await tried(() =>
    sheet.getByText("Mehr Angaben", { exact: true }).click({ timeout: SHORT_MS }),
  );
  const opened = clicked && (await disclosureOpen(sheet));
  const state = opened ? "open" : clicked ? "still closed" : "missing";
  ctx.check(boolCheck("step 2: the disclosure Mehr Angaben opens", opened, state));
  return opened;
}

/** The marker goes into its field when the field is on the step; "stop" when it does not take the text. */
async function fillMarker(ctx: FlowContext, sheet: Locator, marker: string): Promise<StepTwo> {
  const field = sheet.getByRole("textbox", { name: /^Kennzeichen/ });
  if (!(await shownWithin(field, SHORT_MS))) return "unmarked";
  const filled = await tried(() => field.fill(marker, { timeout: SHORT_MS }));
  ctx.check(
    boolCheck("step 2: the marker field takes the marker", filled, filled ? "filled" : "missing"),
  );
  return filled ? "marked" : "stop";
}

/**
 * Step 2: the place (the first one of the list), then the disclosure "Mehr Angaben", which is closed when the step comes in, and
 * the marker when the field is on the step. The checks name what is missing.
 */
async function fillStepTwo(ctx: FlowContext, marker: string): Promise<StepTwo> {
  const { page } = ctx;
  const sheet = layerOf(page, "Pflanze");
  const placed = await tried(() =>
    sheet.getByLabel("Standort", { exact: true }).selectOption({ index: 1 }, { timeout: SHORT_MS }),
  );
  ctx.check(
    boolCheck("step 2: the place takes the first list entry", placed, placed ? "set" : "missing"),
  );
  const opened = await openMoreFields(ctx, sheet);
  if (!placed || !opened) return "stop";
  const marked = await fillMarker(ctx, sheet, marker);
  if (marked === "stop") return "stop";
  const stepShown = await shownWithin(page.getByText(/^Schritt 2 von \d+/).first(), SHORT_MS);
  ctx.check(
    boolCheck("step 2: the step line Schritt 2 shows", stepShown, stepShown ? "shown" : "missing"),
  );
  const bar = await shownWithin(newPlantAction(page), SHORT_MS);
  ctx.check(boolCheck("step 2: the action Anlegen is in the bar", bar, bar ? "shown" : "missing"));
  ctx.check(focusCheck(await focusOf(page)));
  await ctx.shot("step-two");
  return marked;
}

/**
 * The save: the sheet closes, the new plant page shows (its tab Überblick is selected), and no toast says so. Returns true when
 * the plant page shows.
 */
async function saveAndCheck(ctx: FlowContext): Promise<boolean> {
  const { page } = ctx;
  const pressed = await tried(() => newPlantAction(page).click({ timeout: SHORT_MS }));
  ctx.check(
    boolCheck("save: the action Anlegen is pressed", pressed, pressed ? "pressed" : "missing"),
  );
  if (!pressed) return false;
  const closed = await page
    .waitForURL((url) => !url.search.includes("sheet=new-plant"), { timeout: LONG_MS })
    .then(() => true)
    .catch(() => false);
  ctx.check(
    boolCheck("save: the sheet closes", closed, closed ? "closed" : `still open at ${page.url()}`),
  );
  const overview = await shownWithin(
    page.getByRole("tab", { name: "Überblick", selected: true }),
    LONG_MS,
  );
  ctx.check(
    boolCheck(
      "save: the new plant page shows (tab Überblick selected)",
      overview,
      overview ? "shown" : "missing",
    ),
  );
  await settle(page);
  ctx.check(toastCheck(await toastCountOf(page)));
  await ctx.shot("created");
  return overview;
}

export default defineFlow({
  name: "plant-create-step-two",
  title:
    "Pflanze anlegen: step 1 takes a species, step 2 saves; the sheet closes and the new plant page shows (US-QS-32)",
  screen: "collection-view-plants-sheet-new-plant",
  async run(ctx) {
    const { page, base } = ctx;
    const marker = `DC ${Date.now().toString(36).slice(-5)}`;
    await oneAtATime(page, "plant-create-step-two", async () => {
      await page.goto(`${base}/collection?view=plants&sheet=new-plant`);
      const picked = await chooseFirstHit(page);
      ctx.check(
        boolCheck(
          `step 1: the search offers a suggestion for "${SPECIES_QUERY}"`,
          picked,
          picked ? "picked" : "no suggestion",
        ),
      );
      if (!picked) return;
      const step = await fillStepTwo(ctx, marker);
      if (step === "stop") return;
      if (!(await saveAndCheck(ctx))) return;
      if (step === "unmarked") await markOnPlantPage(ctx, marker);
      await markerShownCheck(ctx, marker);
    });
  },
});
