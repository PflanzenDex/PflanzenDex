import { settle } from "../../../display/one-screen/fit";
import { layerOf } from "../../../fixtures";
import type { FlowContext } from "../../flow";

// The helpers of the plant-layer flows of issue 3041: the first plant of the collection, its measure sheet and the history of its
// measurements. The growth flow (growth-line-after-measure) keeps its own copies, so it does not change with these.

export const SHORT_MS = 10_000;
export const LONG_MS = 20_000;

type Page = FlowContext["page"];

/** A day `days` before today on the local calendar: the date input's value (YYYY-MM-DD) and the date the app shows (dd.mm.yyyy). */
export function dayAgo(days: number): { input: string; shown: string } {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    input: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    shown: `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`,
  };
}

/** Opens the first plant of the collection (the plants view), on its tab `tab` when one is given. */
export async function openFirstPlant(page: Page, base: string, tab?: string): Promise<void> {
  await page.goto(`${base}/collection?view=plants`);
  await settle(page);
  await page.locator('ul[aria-label="Pflanzen"] a').first().click({ timeout: SHORT_MS });
  if (tab) await page.getByRole("tab", { name: tab, exact: true }).click({ timeout: SHORT_MS });
}

/** Opens the measure sheet ("Messen") of the first plant and returns the sheet. */
export async function openMeasureSheet(
  page: Page,
  base: string,
): Promise<ReturnType<typeof layerOf>> {
  await openFirstPlant(page, base);
  await page
    .getByRole("button", { name: /^messen/i })
    .first()
    .click({ timeout: SHORT_MS });
  return layerOf(page, "Messen");
}

/** Saves one measurement in the open measure sheet; `note` is kept so that the seed reset removes it. True when the save came back ok. */
export async function saveMeasurement(
  page: Page,
  value: string,
  date: string,
  note: string,
): Promise<boolean> {
  const sheet = layerOf(page, "Messen");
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

/** Opens the list of measurements of the first plant: the tab "Verlauf", then the link "Wachstum und Kurve". */
export async function openHistory(page: Page, base: string): Promise<void> {
  await openFirstPlant(page, base, "Verlauf");
  await page
    .getByRole("link", { name: "Wachstum und Kurve", exact: true })
    .click({ timeout: SHORT_MS });
  await settle(page);
}
