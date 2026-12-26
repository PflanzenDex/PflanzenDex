import { settle } from "../../../display/one-screen/fit";
import { layerOf } from "../../../fixtures";
import { boolCheck, heightCheck, stillCheck, type Boxes, type Check } from "../../check";
import { boxesOf, contentHeightOf, shownWithin } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";

// US-ACH-05, SG-FEED-05 (issue 2878, item 8): after a measurement save the line of "Verlauf ansehen" shows "N cm seit <Datum>".
// A growth moment needs a healthy measurement that rises above the first one, at least MIN_GROWTH_SPAN_DAYS (90) after it, so the
// flow first saves an older measurement FIRST_DAYS_AGO days back, then the measurement of today. The link and the height of the
// sheet content are compared from the tap on "Messung sichern" (read after the last field is filled, so the scroll of the sheet is
// the one the save leaves) to the shown growth line, so nothing moves on the phone widths (issue 3035). The link is read there and
// not before the fields are filled: a field that takes the focus scrolls the sheet under the finger (16 px at 360 x 640, where the
// sheet scrolls), and that scroll is the keeper's, not a move that the save makes. The height is that of the sheet's scrolling
// content, not of the page behind it: the save adds its note to the card of the last measurement behind the sheet (8 px at
// 360 x 640, where the page scrolls), which no one sees under the sheet. Every save carries the note "DC <code>" (the
// note sits behind "Mehr Angaben", opened when its field is hidden), which the seed reset removes (measurement notes 'DC %').
// The older value sits below the 99,5 that the account's Adiantum holds from an earlier run without a note (an unmarked residue of
// issue 2878, which the reset cannot remove): every same-day measurement is then a rise, whichever of them the history sorts last.
// The line joins its parts with non-breaking spaces (keepTogether), so the pattern takes any whitespace.

const GROWTH = /\d+(?:,\d)?\s+cm\s+seit\s+\d{1,2}\.\d{1,2}\.\d{4}/;
const FIRST_VALUE = "90";
const FIRST_DAYS_AGO = 120;
const VALUE = "102,5";
const SHORT_MS = 10_000;
const LONG_MS = 20_000;

type Sheet = ReturnType<typeof layerOf>;
type Page = FlowContext["page"];

/** The date a date input takes (YYYY-MM-DD): `days` days before today on the local calendar. */
function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** One measurement as the keeper types it: the value in cm, its date (YYYY-MM-DD) and the note. */
type Entry = { value: string; date: string; note: string };

/**
 * Fills and saves the measure sheet once; true when the save request came back ok. `beforeTap` runs after the last field is
 * filled and right before the tap on "Messung sichern": the moment from which nothing may move.
 */
async function saveMeasure(
  sheet: Sheet,
  page: Page,
  entry: Entry,
  beforeTap: () => Promise<void> = async () => {},
): Promise<boolean> {
  const { value, date, note } = entry;
  await sheet.getByRole("textbox", { name: /^Messwert/ }).fill(value, { timeout: SHORT_MS });
  await sheet.getByLabel("Datum", { exact: true }).fill(date, { timeout: SHORT_MS });
  const noteField = sheet.getByRole("textbox", { name: "Notiz (optional)", exact: true });
  if (!(await noteField.isVisible())) {
    await sheet.getByText("Mehr Angaben", { exact: true }).click({ timeout: SHORT_MS });
  }
  await noteField.fill(note, { timeout: SHORT_MS });
  const answered = page
    .waitForResponse((r) => r.request().method() === "POST", { timeout: LONG_MS })
    .then(
      (r) => r.ok(),
      () => false,
    );
  await beforeTap();
  await sheet
    .getByRole("button", { name: "Messung sichern", exact: true })
    .click({ timeout: SHORT_MS });
  return answered;
}

/** Opens the measure sheet of the first plant of the collection. */
async function openMeasureSheet(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/collection?view=plants`);
  await settle(page);
  await page.locator('ul[aria-label="Pflanzen"] a').first().click({ timeout: SHORT_MS });
  await page
    .getByRole("button", { name: /^messen/i })
    .first()
    .click({ timeout: SHORT_MS });
}

/** The check that the save request of a measurement came back ok. */
const savedCheck = (name: string, ok: boolean): Check =>
  boolCheck(name, ok, ok ? "saved" : "the save request failed or did not come");

export default defineFlow({
  name: "growth-line-after-measure",
  title:
    'Wachstum nach dem Messen: die Zeile von "Verlauf ansehen" zeigt N cm seit <Datum>, und nichts rückt',
  screen: "plant-measure",
  run: async (ctx) => {
    const { page, base } = ctx;
    const note = `DC ${Date.now().toString(36).slice(-5)}`;
    await oneAtATime(page, "growth-line-after-measure", async () => {
      await openMeasureSheet(page, base);
      const sheet = layerOf(page, "Messen");
      const link = page.getByRole("link", { name: "Verlauf ansehen", exact: true });
      const line = page.locator('[data-slot="history-line"]').filter({ has: link });
      await settle(page);
      const older = await saveMeasure(sheet, page, {
        value: FIRST_VALUE,
        date: isoDaysAgo(FIRST_DAYS_AGO),
        note,
      });
      ctx.check(savedCheck(`history: the measurement ${FIRST_DAYS_AGO} days back is saved`, older));
      await settle(page);
      let linkBefore: Boxes = {};
      let heightBefore = 0;
      const saved = await saveMeasure(
        sheet,
        page,
        { value: VALUE, date: isoDaysAgo(0), note },
        async () => {
          linkBefore = await boxesOf({ link });
          heightBefore = await contentHeightOf(link);
        },
      );
      ctx.check(savedCheck("save: the measurement of today is saved", saved));
      const grown = line.filter({ hasText: GROWTH });
      const shown = await shownWithin(grown, LONG_MS);
      const said = shown
        ? ((await grown.first().textContent()) ?? "").replace(/\s+/g, " ").trim()
        : "not shown";
      ctx.check(
        boolCheck(
          'growth: the line of "Verlauf ansehen" says N cm seit <Datum> (SG-FEED-05)',
          shown,
          said,
        ),
      );
      await settle(page);
      ctx.check(stillCheck(linkBefore, await boxesOf({ link })));
      ctx.check({
        ...heightCheck(heightBefore, await contentHeightOf(link)),
        name: "still: the height of the sheet content does not change",
      });
      await ctx.shot("measured");
    });
  },
});
