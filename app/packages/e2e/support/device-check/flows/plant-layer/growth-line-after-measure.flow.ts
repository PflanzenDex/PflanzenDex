import { settle } from "../../../display/one-screen/fit";
import { layerOf } from "../../../fixtures";
import { boolCheck, heightCheck, stillCheck } from "../../check";
import { boxesOf, pageHeightOf, shownWithin } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";

// US-ACH-05, SG-FEED-05 (issue 2878, item 8): after a measurement save the line of "Verlauf ansehen" shows "N cm seit <Datum>".
// A growth moment needs a healthy measurement that rises above the first one, at least MIN_GROWTH_SPAN_DAYS (90) after it, so the
// flow first saves an older measurement FIRST_DAYS_AGO days back, then the measurement of today. The link and the page height are
// compared before and after the save of today, so nothing moves on the phone widths. Every save carries the note "DC <code>" (the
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

/** Fills and saves the measure sheet once; true when the save request came back ok. */
async function saveMeasure(sheet: Sheet, page: Page, entry: Entry): Promise<boolean> {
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
  await sheet
    .getByRole("button", { name: "Messung sichern", exact: true })
    .click({ timeout: SHORT_MS });
  return answered;
}

export default defineFlow({
  name: "growth-line-after-measure",
  title:
    'Wachstum nach dem Messen: die Zeile von "Verlauf ansehen" zeigt N cm seit <Datum>, und nichts rückt',
  screen: "plant-measure",
  run: async (ctx) => {
    const { page, base } = ctx;
    const note = `DC ${Date.now().toString(36).slice(-5)}`;
    await oneAtATime(page, "growth-line-after-measure", async () => {
      await page.goto(`${base}/collection?view=plants`);
      await settle(page);
      await page.locator('ul[aria-label="Pflanzen"] a').first().click({ timeout: SHORT_MS });
      await page
        .getByRole("button", { name: /^messen/i })
        .first()
        .click({ timeout: SHORT_MS });
      const sheet = layerOf(page, "Messen");
      const link = page.getByRole("link", { name: "Verlauf ansehen", exact: true });
      const line = page.locator('[data-slot="history-line"]').filter({ has: link });
      await settle(page);
      const older = await saveMeasure(sheet, page, {
        value: FIRST_VALUE,
        date: isoDaysAgo(FIRST_DAYS_AGO),
        note,
      });
      ctx.check(
        boolCheck(
          `history: the measurement ${FIRST_DAYS_AGO} days back is saved`,
          older,
          older ? "saved" : "the save request failed or did not come",
        ),
      );
      await settle(page);
      const linkBefore = await boxesOf({ link });
      const heightBefore = await pageHeightOf(page);
      const saved = await saveMeasure(sheet, page, { value: VALUE, date: isoDaysAgo(0), note });
      ctx.check(
        boolCheck(
          "save: the measurement of today is saved",
          saved,
          saved ? "saved" : "the save request failed or did not come",
        ),
      );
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
      ctx.check(heightCheck(heightBefore, await pageHeightOf(page)));
      await ctx.shot("measured");
    });
  },
});
