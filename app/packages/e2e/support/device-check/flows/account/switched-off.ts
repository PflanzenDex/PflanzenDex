import type { Locator, Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { layerOf } from "../../../fixtures";
import { newPlantAction } from "../../../new-plant";
import { shownWithin } from "../../check.page";
import { tried } from "../../plant/steps";

// FX-87 (issue 3008): helpers of the switched-off flow. The keeper's switches sit on the page of each function below
// /account/functions (`[name="keeper-<feature>"]`); a switch writes at once. The plant, its pot and its wish are made by the flow
// ("DC <code>"), and the seed resets the rows named 'DC %', so the demo lists keep their baselines.

export const SHORT_MS = 10_000;
export const LONG_MS = 20_000;
const SPECIES_QUERY = "Dieffenbachia seguine";
const WISH_OPEN = "Geräte-Wunsch erfassen";

/** A function of the overview whose keeper switch the flow turns off: its row, its name and its feature. */
export type Keeper = { row: RegExp; label: string; feature: string };

export const KEEPERS: readonly Keeper[] = [
  { row: /^Umtopfen/, label: "Umtopfen", feature: "repot_planner" },
  { row: /^Neue Blätter/, label: "Neue Blätter", feature: "leaf_log" },
  { row: /^Wunschliste/, label: "Wunschliste", feature: "wishlist" },
];

/** Polls `test` every 250 ms until it holds; false when it still does not hold after `ms`. */
async function until(test: () => Promise<boolean>, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  for (;;) {
    if (await test().catch(() => false)) return true;
    if (Date.now() >= end) return false;
    await new Promise((done) => setTimeout(done, 250));
  }
}

/**
 * The switch is controlled: its checked state follows the saved value a moment after the tap, so `setChecked` (which demands
 * the state change at once) fails while the write goes through. The switch is disabled while a write runs, so the flow waits
 * until it is enabled, taps it, and waits for the state to settle.
 */
async function settledAt(sw: Locator, on: boolean, ms: number): Promise<boolean> {
  return until(async () => (await sw.isChecked()) === on, ms);
}

/** The result of one keeper switch: `ok`, or `why` the switch did not take the value (the check names it). */
export type KeeperSet = { ok: boolean; why: string };

/** Sets one keeper switch from the functions page; `ok` when the switch shows the value afterwards. */
export async function setKeeper(page: Page, keeper: Keeper, on: boolean): Promise<KeeperSet> {
  const opened = await tried(() =>
    page.getByRole("link", { name: keeper.row }).first().click({ timeout: SHORT_MS }),
  );
  if (!opened) return { ok: false, why: `the row "${keeper.label}" takes no tap` };
  const sw = page.locator(`[name="keeper-${keeper.feature}"]`);
  const shown = await tried(() => sw.waitFor({ state: "attached", timeout: SHORT_MS }));
  if (!shown) return { ok: false, why: `the switch of "${keeper.label}" is not on its page` };
  const enabled = await until(() => sw.isEnabled({ timeout: SHORT_MS }), LONG_MS);
  if (!enabled) return { ok: false, why: `the switch of "${keeper.label}" stays disabled` };
  const before = await sw.isChecked({ timeout: SHORT_MS }).catch(() => null);
  // No `force`: the function's page slides in by a view transition, which takes every press until it has ended. Without it
  // the click waits until the box itself receives it.
  if (before !== on) await tried(() => sw.click({ timeout: SHORT_MS }));
  const value = await settledAt(sw, on, LONG_MS);
  const after = await sw.isChecked().catch(() => null);
  // Back to the overview, where the next row is.
  await page.goBack();
  await sw.waitFor({ state: "detached", timeout: SHORT_MS }).catch(() => undefined);
  const why = `the switch reads ${String(after)} after a tap (was ${String(before)})`;
  return value ? { ok: true, why: "" } : { ok: false, why };
}

/** Makes an open wish named `name` on the equipment wishes; true when its form closed (the wish was saved). */
export async function makeWish(page: Page, name: string): Promise<boolean> {
  await page.getByRole("button", { name: WISH_OPEN, exact: true }).click({ timeout: SHORT_MS });
  const layer = layerOf(page, WISH_OPEN);
  await layer
    .getByRole("combobox", { name: "Art", exact: true })
    .selectOption({ index: 1 }, { timeout: SHORT_MS })
    .catch(() => undefined);
  await layer.getByRole("textbox", { name: "Name", exact: true }).fill(name, { timeout: SHORT_MS });
  await layer
    .getByRole("button", { name: "Wunsch sichern", exact: true })
    .click({ timeout: SHORT_MS });
  return tried(() => layer.waitFor({ state: "hidden", timeout: LONG_MS }));
}

/**
 * Creates the plant of the species (the first suggestion) at the first place of the list, with `marker` when the field asks for
 * one; the plant page stays open. Returns null when the page opens, else the step that failed: each step names itself, so the
 * report says where a create stops.
 */
export async function createPlant(
  page: Page,
  base: string,
  marker: string,
): Promise<string | null> {
  await page.goto(`${base}/collection?view=plants&sheet=new-plant`);
  await settle(page);
  const typed = await tried(() =>
    page.getByLabel("Art", { exact: true }).fill(SPECIES_QUERY, { timeout: SHORT_MS }),
  );
  if (!typed) return 'the search field "Art" is missing';
  // The suggestions of step 1 are a list named "Treffer" (onboarding species-step), each one a button; the grid of the catalog
  // search is a different list and is not on this step.
  const hits = page.getByRole("list", { name: "Treffer", exact: true }).getByRole("button");
  const shown = await tried(() => hits.first().waitFor({ timeout: LONG_MS }));
  if (!shown) {
    const text = await layerOf(page, "Pflanze anlegen")
      .innerText({ timeout: SHORT_MS })
      .catch(() => "no layer");
    return `no suggestion for "${SPECIES_QUERY}" (${await hits.count()} buttons; the sheet says: ${text.replace(/\s+/g, " ").slice(0, 160)})`;
  }
  const picked = await tried(() => hits.first().click({ timeout: SHORT_MS }));
  if (!picked) return `the suggestion takes no click (${await hits.count()} buttons)`;
  // Read inside the sheet layer, as plant-create-step-two does: in batch 6 the form-role query of new-plant.ts found no "Standort".
  const place = layerOf(page, "Pflanze anlegen").getByLabel("Standort", { exact: true });
  const placed = await tried(() => place.selectOption({ index: 1 }, { timeout: SHORT_MS }));
  if (!placed) return `the place "Standort" is missing on step 2 (${await place.count()} matches)`;
  // A second plant of a species the account owns needs a marker ("Kennzeichen"), or "Anlegen" refuses (MarkerSection).
  const mark = layerOf(page, "Pflanze anlegen").getByRole("textbox", { name: /^Kennzeichen/ });
  if (await shownWithin(mark, SHORT_MS)) {
    const marked = await tried(() => mark.fill(marker, { timeout: SHORT_MS }));
    if (!marked) return 'the marker "Kennzeichen" takes no text';
  }
  const saved = await tried(() => newPlantAction(page).click({ timeout: SHORT_MS }));
  if (!saved) return '"Anlegen" is missing';
  const open = await tried(() =>
    page.getByRole("tab", { name: "Überblick", selected: true }).waitFor({ timeout: LONG_MS }),
  );
  return open ? null : "the plant page does not open after Anlegen";
}

/** Creates the pot `name` (12 cm) from the Pflege tab; true when the pot layer closed. */
async function createPot(page: Page, name: string): Promise<boolean> {
  const add = await tried(() =>
    page.getByRole("button", { name: "Topf erfassen", exact: true }).click({ timeout: SHORT_MS }),
  );
  if (!add) return false;
  const layer = layerOf(page, "Topf erfassen");
  await layer.getByLabel("Name", { exact: true }).fill(name, { timeout: SHORT_MS });
  await layer.getByLabel(/^Durchmesser/).fill("12", { timeout: SHORT_MS });
  await layer
    .getByRole("button", { name: "Topf sichern", exact: true })
    .click({ timeout: SHORT_MS });
  return tried(() => layer.waitFor({ state: "hidden", timeout: LONG_MS }));
}

/**
 * Records a repot of the plant today into the pot `name`: the pot is made first, then "Umtopfen eintragen" saves the repot.
 * Returns null when the repot is saved, else the step that failed (the check names it). The new pot joins the list of pots
 * after the save, so the flow waits for its option before it reads it.
 */
export async function repotInto(page: Page, name: string): Promise<string | null> {
  const tab = await tried(() =>
    page.getByRole("tab", { name: "Pflege", exact: true }).click({ timeout: SHORT_MS }),
  );
  if (!tab) return 'the tab "Pflege" takes no tap';
  if (!(await createPot(page, name))) return "the pot layer does not close";
  const opened = await tried(() =>
    page
      .getByRole("button", { name: "Umtopfen eintragen", exact: true })
      .click({ timeout: SHORT_MS }),
  );
  if (!opened) return 'the button "Umtopfen eintragen" takes no tap';
  const form: Locator = layerOf(page, "Pflanze umtopfen");
  const select = form.getByLabel("In welchen Topf?", { exact: true });
  const option = select.locator("option", { hasText: name }).first();
  const listed = await tried(() => option.waitFor({ state: "attached", timeout: LONG_MS }));
  if (!listed) return `the pot "${name}" is not in the list of pots`;
  const value = await option.getAttribute("value", { timeout: SHORT_MS }).catch(() => null);
  if (value === null) return "the pot option has no value";
  const picked = await tried(() => select.selectOption(value, { timeout: SHORT_MS }));
  if (!picked) return "the pot cannot be selected";
  const saved = await tried(() =>
    form.getByRole("button", { name: "Sichern", exact: true }).click({ timeout: SHORT_MS }),
  );
  if (!saved) return 'the button "Sichern" takes no tap';
  const closed = await tried(() => form.waitFor({ state: "hidden", timeout: LONG_MS }));
  return closed ? null : "the repot layer stays open";
}

/** The facts of the plant overview: the last repot and the pot, shown whether the repot switch is on or off. */
export async function factsShown(page: Page): Promise<{ last: boolean; pot: boolean }> {
  // The facts are rows of the group of the overview: the value stands after its label in the row.
  const value = (label: string) => page.locator(`li span:text-is("${label}") + span`);
  return {
    // The labels stand before the read has answered, so only an answered value counts (issue 3109).
    last: await shownWithin(
      value("Zuletzt umgetopft")
        .filter({ hasText: /^(?!nicht geladen)./ })
        .first(),
      LONG_MS,
    ),
    pot: await shownWithin(value("Topf").filter({ hasText: /^DC / }).first(), LONG_MS),
  };
}
