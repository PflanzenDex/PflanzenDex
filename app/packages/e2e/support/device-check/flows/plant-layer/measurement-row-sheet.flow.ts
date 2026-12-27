import { boolCheck, focusCheck } from "../../check";
import { focusOf, shownWithin } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";
import { dayAgo, LONG_MS, openHistory, openMeasureSheet, saveMeasurement, SHORT_MS } from "./steps";

// q-051 (issue 3041): a reading of the history is changed in place. "Bearbeiten" corrects its value and its date, "Löschen" keeps
// the row as "Gelöscht · Rückgängig" for the undo window (8 s) and "Rückgängig" puts it back. The flow makes its own reading (its
// note "DC <code>" is removed by the seed reset), changes it, deletes it, undoes the delete and deletes it for good once the undo
// window has closed, so the history keeps no row of this run.

const VALUE = "46,5";
const EDITED = "48";
const UNDO_WAIT_MS = 11_000;

type Reading = { value: string; shown: string };
type Page = FlowContext["page"];

/** The row of a reading in the history, by its value and its date as the row shows them ("46,5 cm · 17.12.2026"). */
function rowOf(page: Page, reading: Reading) {
  return page
    .locator("button[data-grid-tab]")
    .filter({ hasText: `${reading.value} cm · ${reading.shown}` });
}

/** Opens the row of the reading and changes its value or its date in the sheet "Bearbeiten". */
async function editRow(
  page: Page,
  reading: Reading,
  change: { value?: string; date?: string },
): Promise<void> {
  await rowOf(page, reading).first().click({ timeout: SHORT_MS });
  // The row sheet is the only one with "Bearbeiten" in view: a closed sheet of an earlier edit stays in the DOM, so the last
  // dialog is not the one to scope to.
  await page.getByRole("button", { name: "Bearbeiten", exact: true }).click({ timeout: SHORT_MS });
  const dialog = page.getByRole("dialog", { name: "Messung", exact: true });
  if (change.value) {
    await dialog
      .getByRole("textbox", { name: /^Messwert/ })
      .fill(change.value, { timeout: SHORT_MS });
  }
  if (change.date) {
    await dialog.getByLabel("Datum", { exact: true }).fill(change.date, { timeout: SHORT_MS });
  }
  await dialog
    .getByRole("button", { name: "Messung sichern", exact: true })
    .click({ timeout: SHORT_MS });
  // The sheet closes after the save; the next row click waits for it, or a click on the closing sheet is lost.
  await dialog.waitFor({ state: "hidden", timeout: LONG_MS });
}

/** Opens the row of the reading and deletes it ("Löschen" in its sheet; the delete asks nothing). */
async function deleteRow(page: Page, reading: Reading): Promise<void> {
  await rowOf(page, reading).first().click({ timeout: SHORT_MS });
  await page.getByRole("button", { name: "Löschen", exact: true }).click({ timeout: SHORT_MS });
}

/** Changes the value, then the date of the reading; each change shows in the row. */
async function correct(ctx: FlowContext, reading: Reading): Promise<boolean> {
  const { page, check } = ctx;
  const moved = dayAgo(4);
  await editRow(page, reading, { value: EDITED });
  reading.value = EDITED;
  const valueShown = await shownWithin(rowOf(page, reading), LONG_MS);
  check(boolCheck("edit: the changed value shows in its row", valueShown, reading.value));
  await editRow(page, reading, { date: moved.input });
  reading.shown = moved.shown;
  const dateShown = await shownWithin(rowOf(page, reading), LONG_MS);
  check(boolCheck("edit: the corrected date moves the row", dateShown, moved.shown));
  return valueShown && dateShown;
}

/** Deletes the reading, checks the row that stays in place, then undoes the delete and checks the reading is back. */
async function deleteAndUndo(ctx: FlowContext, reading: Reading): Promise<void> {
  const { page, check, shot } = ctx;
  await deleteRow(page, reading);
  // The undo button is named "Rückgängig: <subject>" (undo-row.tsx); the result "Gelöscht" is its own span before the dot.
  const undo = page.getByRole("button", { name: /^Rückgängig/ }).first();
  const offered = await shownWithin(undo, SHORT_MS);
  const says =
    offered && (await shownWithin(page.getByText("Gelöscht", { exact: true }), SHORT_MS));
  check(
    boolCheck(
      "delete: the row stays in place as Gelöscht · Rückgängig",
      says,
      says ? "shown" : "not shown",
    ),
  );
  check(focusCheck(await focusOf(page)));
  await shot("deleted");
  if (offered) await undo.click({ timeout: SHORT_MS });
  const back = await shownWithin(rowOf(page, reading), LONG_MS);
  check(boolCheck("undo: the reading is back with its value and date", back, reading.shown));
  await shot("restored");
}

/** Deletes the reading for good: once the undo window has closed, the row is gone. */
async function deleteForGood(ctx: FlowContext, reading: Reading): Promise<boolean> {
  const { page, check } = ctx;
  await deleteRow(page, reading);
  await page.waitForTimeout(UNDO_WAIT_MS);
  const left = await shownWithin(rowOf(page, reading), 1_000);
  check(
    boolCheck(
      "delete: the reading is gone when the undo window has closed",
      !left,
      left ? "still listed" : "gone",
    ),
  );
  return !left;
}

/** Makes the reading of this run through the measure sheet; true when the history lists it. */
async function makeReading(ctx: FlowContext, reading: Reading, code: string): Promise<boolean> {
  const { page, base, check } = ctx;
  await openMeasureSheet(page, base);
  const saved = await saveMeasurement(page, reading.value, dayAgo(3).input, code);
  check(
    boolCheck(
      "save: the reading of this run is saved",
      saved,
      saved ? "saved" : "the save request failed",
    ),
  );
  if (!saved) return false;
  await openHistory(page, base);
  const listed = await shownWithin(rowOf(page, reading), LONG_MS);
  check(boolCheck("history: the new reading is listed", listed, reading.shown));
  return listed;
}

/** Removes the reading when the cycle failed part way: the history is opened again and the row deleted while it is listed. */
async function removeLeftover(ctx: FlowContext, reading: Reading): Promise<void> {
  const { page, base } = ctx;
  await openHistory(page, base).catch(() => undefined);
  if (await shownWithin(rowOf(page, reading), 2_000)) {
    await deleteRow(page, reading).catch(() => undefined);
  }
}

export default defineFlow({
  name: "measurement-row-sheet",
  title:
    'Measurement row: "Bearbeiten" changes a reading, "Löschen" keeps it as "Gelöscht · Rückgängig" (q-051, issue 3041)',
  screen: "collection-plant-layer",
  run: async (ctx) => {
    const code = `DC ${Date.now().toString(36).slice(-5)}`;
    const reading: Reading = { value: VALUE, shown: dayAgo(3).shown };
    let gone = false;
    await oneAtATime(ctx.page, "plant-measure", async () => {
      try {
        if (!(await makeReading(ctx, reading, code))) return;
        if (!(await correct(ctx, reading))) return;
        await deleteAndUndo(ctx, reading);
        gone = await deleteForGood(ctx, reading);
      } finally {
        if (!gone) await removeLeftover(ctx, reading);
      }
    });
  },
});
