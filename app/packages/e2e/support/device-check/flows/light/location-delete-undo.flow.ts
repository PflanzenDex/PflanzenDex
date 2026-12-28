import type { Locator, Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { boolCheck, focusCheck, liveCheck, toastCheck } from "../../check";
import { focusOf, liveTextsOf, shownWithin, toastCountOf } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";

// US-LIC-05 (issues 1987, 2465): an empty location is deleted at once, with no question. Its row stays in its place as
// "Gelöscht · Rückgängig" for the undo window, the focus is not lost to the body, the result is announced and no toast repeats
// it; "Rückgängig" sets the location up again with its name. A location that plants stand at is refused, the sheet stays open
// and says how many plants (P-09, P-10). The flow makes its own location ("DC <base36>") and deletes it again at the end, so the
// seed stays as it is and a run can repeat. The location "Bad" of account test2 (Ben) holds two plants of the seed; the refusal
// is read on it and nothing is written there.

const BAD = /^Bad\b/;
const SHOW_MS = 10_000;

/** The row of a location in the list: its button by name, never the undo button that names it too ("Rückgängig: …"). */
const rowOf = (page: Page, name: string | RegExp): Locator =>
  page
    .getByRole("button", typeof name === "string" ? { name } : { name })
    .filter({ hasNotText: "Rückgängig" });

/** The undo button of a deleted location: its name is the visible word and the subject (SG-FEED-03, 2.5.3). */
const undoOf = (page: Page, name: string): Locator =>
  page.getByRole("button", { name: `Rückgängig: Standort „${name}“`, exact: true });

/** Shows the list of locations (the screen opens it; the segment exists only when the lights are listed too). */
async function showLocationList(page: Page): Promise<void> {
  const segment = page.getByRole("button", { name: /^Standorte \(\d+\)$/ });
  if (await segment.isVisible().catch(() => false)) await segment.click();
}

/** Makes an empty location through "Neuer Standort" (no light zone: the location exists without one). */
async function createLocation(page: Page, name: string): Promise<void> {
  await showLocationList(page);
  await page.getByRole("button", { name: "Neuer Standort" }).click();
  const form = page.getByRole("form", { name: "Standort anlegen" });
  await form.getByLabel("Name").fill(name);
  await page.locator("button[data-form-bar]", { hasText: "Anlegen" }).click();
  await rowOf(page, name).first().waitFor({ timeout: SHOW_MS });
}

/** Opens the layer of a location's row and returns its delete button. */
async function openLayer(page: Page, name: string | RegExp): Promise<Locator> {
  await rowOf(page, name).first().click();
  const remove = page.getByRole("button", { name: "Standort löschen", exact: true });
  await remove.waitFor({ timeout: SHOW_MS });
  return remove;
}

/** Deletes the location of the row `name` from its layer (the delete asks nothing, SG-SHEET-06). */
async function deleteLocation(page: Page, name: string): Promise<void> {
  const remove = await openLayer(page, name);
  await remove.click();
  await page.getByRole("dialog", { name: "Standort", exact: true }).waitFor({
    state: "detached",
    timeout: SHOW_MS,
  });
}

/** The row text of the undo row, read as the card shows it ("Gelöscht · Rückgängig"). */
async function undoRowText(undo: Locator): Promise<string> {
  return undo.evaluate((el) => (el.parentElement?.textContent ?? "").replace(/\s+/g, " ").trim());
}

/** Creates, deletes, undoes and deletes again one empty location; the checks are recorded in the cell. */
async function emptyLocationCycle(ctx: FlowContext, name: string): Promise<void> {
  const { page } = ctx;
  await createLocation(page, name);
  await deleteLocation(page, name);
  const undo = undoOf(page, name);
  const offered = await shownWithin(undo, SHOW_MS);
  ctx.check(
    boolCheck("delete: the undo row is shown in place", offered, offered ? "shown" : "gone"),
  );
  const text = offered ? await undoRowText(undo) : "";
  ctx.check(
    boolCheck(
      "delete: the row says Gelöscht · Rückgängig",
      text === "Gelöscht · Rückgängig",
      text || "no row",
    ),
  );
  ctx.check(focusCheck(await focusOf(page)));
  ctx.check(toastCheck(await toastCountOf(page)));
  ctx.check(liveCheck(await liveTextsOf(page), `Standort „${name}“ gelöscht.`));
  await ctx.shot("deleted");

  // The undo sets the location up again: its row is a button again, and the result is announced.
  if (offered) await undo.click();
  const back = await shownWithin(rowOf(page, name), SHOW_MS);
  ctx.check(boolCheck("undo: the location is set up again", back, back ? "listed" : "not listed"));
  ctx.check(liveCheck(await liveTextsOf(page), `Standort „${name}“ ist wieder da.`));
  await settle(page);
  await ctx.shot("restored");
}

interface Said {
  readonly seen: boolean;
  /** The number in the text, `NaN` without one. */
  readonly count: number;
}

async function countIn(text: Locator): Promise<Said> {
  const seen = await shownWithin(text, SHOW_MS);
  const count = seen ? Number((await text.innerText()).match(/\d+/)?.[0] ?? NaN) : NaN;
  return { seen, count };
}

const orNone = (n: number) => (Number.isNaN(n) ? "none" : n);

function checkRefusal(ctx: FlowContext, sheet: Said, refusal: Said): void {
  ctx.check(
    boolCheck(
      "refusal: a location with plants says how many stand there and what to do",
      refusal.seen,
      refusal.seen ? `${refusal.count} plant(s)` : "no refusal",
    ),
  );
  ctx.check(
    boolCheck(
      "refusal: the count is the one the sheet showed before the delete",
      refusal.seen && sheet.seen && refusal.count === sheet.count,
      `sheet ${orNone(sheet.count)}, refusal ${orNone(refusal.count)}`,
    ),
  );
}

/** A location that plants stand at is refused: the sheet says how many (Q-139), and the count is the one the sheet showed. */
async function refusalCycle(ctx: FlowContext): Promise<void> {
  const { page } = ctx;
  await showLocationList(page);
  const remove = await openLayer(page, BAD);
  const note = page.getByText(/^Gilt für \d+\s+Pflanzen? in „Bad“\.$/).first();
  const sheetSaid = await countIn(note);
  await remove.click();
  const refusal = page
    .getByText(/Hier stehen? noch \d+\s+Pflanzen?\. Stelle sie zuerst um\./)
    .first();
  checkRefusal(ctx, sheetSaid, await countIn(refusal));
  await ctx.shot("refused");
  // The refusal writes nothing: the location stays in the list, and the sheet closes with Escape.
  await page.keyboard.press("Escape");
  const listed = await shownWithin(rowOf(page, BAD).first(), SHOW_MS);
  ctx.check(
    boolCheck("refusal: the location stays in the list", listed, listed ? "listed" : "gone"),
  );
}

export default defineFlow({
  name: "location-delete-undo",
  title:
    "A deleted location says Gelöscht · Rückgängig, undo restores it, plants refuse the delete (US-LIC-05, issue 1987)",
  screen: "collection-view-plants-manage-locations-list-locations",
  async run(ctx) {
    const name = `DC ${Date.now().toString(36).slice(-5)}`;
    try {
      await emptyLocationCycle(ctx, name);
    } finally {
      // The location is deleted again when the cycle failed part way, so the list keeps no row of this run.
      if (await shownWithin(rowOf(ctx.page, name).first(), 2_000)) {
        await deleteLocation(ctx.page, name).catch(() => undefined);
      }
    }
    await refusalCycle(ctx);
  },
});
