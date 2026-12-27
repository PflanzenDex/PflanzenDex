import { settle } from "../../../display/one-screen/fit";
import { layerOf } from "../../../fixtures";
import { boolCheck, type Check } from "../../check";
import { shownWithin } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";

// US-ACH-05, US-QS-32, SG-FEED-04 (issue 2878, item 8; issue 2838): a saved measurement closes "Messen" (SG-SHEET-01), the live
// region says the confirmation with its growth moment "N cm gewachsen seit <Datum>" once, and the plant's page shows the new value.
// A growth moment needs a healthy measurement that rises above the first one, at least MIN_GROWTH_SPAN_DAYS (90) after it, so the
// flow first saves an older measurement FIRST_DAYS_AGO days back, then the measurement of today. Every save carries the note
// "DC <code>" (the note sits behind "Mehr Angaben", opened when its field is hidden), which the seed reset removes (measurement
// notes 'DC %'). The older value sits below the 99,5 that the account's Adiantum holds from an earlier run without a note (an
// unmarked residue of issue 2878, which the reset cannot remove): every same-day measurement is then a rise, whichever of them the
// history sorts last. The words join their parts with non-breaking spaces (keepTogether), so the pattern takes any whitespace.

const GROWTH = /\d+(?:,\d)?\s+cm\s+gewachsen\s+seit\s+\d{1,2}\.\d{1,2}\.\d{4}/;
const FIRST_VALUE = "90";
const FIRST_DAYS_AGO = 120;
const VALUE = "102,5";
const LAST = /Letzte Messung: 102,5\s+cm/;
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

/** Opens the measure sheet from the plant's page. */
async function openFromPlant(page: Page): Promise<void> {
  await page
    .getByRole("button", { name: /^messen/i })
    .first()
    .click({ timeout: SHORT_MS });
}

/** Opens the measure sheet of the first plant of the collection. */
async function openMeasureSheet(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/collection?view=plants`);
  await settle(page);
  await page.locator('ul[aria-label="Pflanzen"] a').first().click({ timeout: SHORT_MS });
  await openFromPlant(page);
}

/** The check that the save request of a measurement came back ok. */
const savedCheck = (name: string, ok: boolean): Check =>
  boolCheck(name, ok, ok ? "saved" : "the save request failed or did not come");

/** The check that the saved measurement closed "Messen" (US-QS-32, SG-SHEET-01). */
async function closedCheck(page: Page, name: string): Promise<Check> {
  const gone = await layerOf(page, "Messen")
    .waitFor({ state: "hidden", timeout: LONG_MS })
    .then(
      () => true,
      () => false,
    );
  return boolCheck(name, gone, gone ? "closed" : "still open");
}

export default defineFlow({
  name: "growth-line-after-measure",
  title:
    "Wachstum nach dem Messen: das Sheet schließt, die Ansage nennt N cm gewachsen seit <Datum>, die Pflanze zeigt den Wert",
  screen: "plant-measure",
  run: async (ctx) => {
    const { page, base } = ctx;
    const note = `DC ${Date.now().toString(36).slice(-5)}`;
    await oneAtATime(page, "growth-line-after-measure", async () => {
      await openMeasureSheet(page, base);
      const sheet = layerOf(page, "Messen");
      await settle(page);
      const older = await saveMeasure(sheet, page, {
        value: FIRST_VALUE,
        date: isoDaysAgo(FIRST_DAYS_AGO),
        note,
      });
      ctx.check(savedCheck(`history: the measurement ${FIRST_DAYS_AGO} days back is saved`, older));
      ctx.check(await closedCheck(page, "close: the older measurement closes Messen"));
      await openFromPlant(page);
      await settle(page);
      const saved = await saveMeasure(sheet, page, { value: VALUE, date: isoDaysAgo(0), note });
      ctx.check(savedCheck("save: the measurement of today is saved", saved));
      ctx.check(await closedCheck(page, "close: the measurement of today closes Messen"));
      const said = page.locator('[aria-live="polite"]').filter({ hasText: GROWTH });
      const heard = await shownWithin(said, LONG_MS);
      ctx.check(
        boolCheck(
          "growth: the live region says N cm gewachsen seit <Datum> after the close (SG-FEED-04)",
          heard,
          heard
            ? ((await said.first().textContent()) ?? "").replace(/\s+/g, " ").trim()
            : "not said",
        ),
      );
      const shown = await shownWithin(page.getByText(LAST), LONG_MS);
      ctx.check(boolCheck("page: the plant shows the new last measurement", shown, `${VALUE} cm`));
      await settle(page);
      await ctx.shot("measured");
    });
  },
});
