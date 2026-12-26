import { settle } from "../../../display/one-screen/fit";
import { boolCheck, liveCheck } from "../../check";
import { liveTextsOf, shownWithin } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";

// Issue 2754 / d-234 (issue 2878, item 10): an uploaded CSV with one good row and one faulty row shows the result view with the
// result counts, the faulty-row download and the announcement. The rows carry "DC <code>" as Kennzeichen, so the seed reset
// (resetDeviceCheckRows, specimen marker 'DC %') removes the plant again; the faulty row names no catalog species. The count line
// is one paragraph with the parts joined by " · ", so it is matched whole.

const SHORT_MS = 10_000;
const LONG_MS = 20_000;
const SPECIES = "Dieffenbachia seguine";
const COUNTS = "Angelegt: 1 · Schon vorhanden: 0 · Übersprungen: 0 · Fehlerhaft: 1";
const SAID = "Import abgeschlossen: 1 angelegt, 0 schon vorhanden, 0 übersprungen, 1 fehlerhaft.";

type Page = FlowContext["page"];

/** Uploads the CSV into the import form and asks for the preview. */
async function uploadCsv(page: Page, csv: string): Promise<void> {
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "pflanzen-dc.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv, "utf8"),
    });
  await page
    .getByRole("button", { name: "Vorschau ansehen", exact: true })
    .click({ timeout: SHORT_MS });
}

/** The preview: its heading, one row ready and one faulty; then the import of the one ready row is started. */
async function checkPreview(ctx: FlowContext): Promise<void> {
  const { page } = ctx;
  const preview = page.getByRole("heading", { name: "Vorschau", exact: true });
  ctx.check(
    boolCheck(
      "preview: the preview heading is shown",
      await shownWithin(preview, LONG_MS),
      "shown",
    ),
  );
  await settle(page);
  ctx.check(
    boolCheck(
      "preview: one row is ready and one faulty",
      await shownWithin(page.getByText("1 fehlerhaft", { exact: true }), SHORT_MS),
      "1 bereit, 1 fehlerhaft",
    ),
  );
  await ctx.shot("preview");
  await page
    .getByRole("button", { name: "1 Pflanze importieren", exact: true })
    .click({ timeout: SHORT_MS });
}

/** The result: its heading, the count line, the reason of the faulty row, the named created row and the download. */
async function checkResult(ctx: FlowContext): Promise<void> {
  const { page } = ctx;
  const result = page.getByRole("heading", { name: "Import abgeschlossen", exact: true });
  ctx.check(
    boolCheck(
      "result: the heading Import abgeschlossen is shown",
      await shownWithin(result, LONG_MS),
      "shown",
    ),
  );
  await settle(page);
  ctx.check(
    boolCheck(
      `result: the count line reads "${COUNTS}"`,
      await shownWithin(page.getByText(COUNTS, { exact: true }), SHORT_MS),
      COUNTS,
    ),
  );
  ctx.check(
    boolCheck(
      "result: the faulty row says why it is not imported (Zeile 3)",
      await shownWithin(
        page.getByText(/Zeile 3: Art „Gibt es nicht DC \S+“ steht nicht im Katalog\./),
        SHORT_MS,
      ),
      "Zeile 3 ... steht nicht im Katalog.",
    ),
  );
  ctx.check(
    boolCheck(
      "result: the created row is named (Zeile 2)",
      await shownWithin(
        page.getByText(/Zeile 2: Dieffenbachia seguine – DC \S+ ist angelegt\./),
        SHORT_MS,
      ),
      "Zeile 2 ... ist angelegt.",
    ),
  );
  ctx.check(
    boolCheck(
      'result: the download of the faulty rows is offered ("Fehlerhafte Zeilen herunterladen")',
      await shownWithin(
        page.getByRole("button", { name: "Fehlerhafte Zeilen herunterladen", exact: true }),
        SHORT_MS,
      ),
      "shown",
    ),
  );
}

/** The announcement is written after the result shows: wait for the live region to hold it, then judge what it holds. */
async function checkAnnouncement(ctx: FlowContext): Promise<void> {
  const { page } = ctx;
  await page
    .waitForFunction(
      (text) =>
        Array.from(document.querySelectorAll("[aria-live]")).some((el) =>
          (el.textContent ?? "").replace(/\s+/g, " ").trim().includes(text),
        ),
      SAID,
      { timeout: LONG_MS },
    )
    .catch(() => undefined);
  ctx.check(liveCheck(await liveTextsOf(page), SAID));
  await ctx.shot("result");
}

export default defineFlow({
  name: "import-result-d234",
  title: "Import: die Ergebnisansicht nennt die Zählung und die fehlerhaften Zeilen, und das passt",
  screen: "collection-import",
  run: async (ctx) => {
    const { page, base } = ctx;
    const code = `DC ${Date.now().toString(36).slice(-5)}`;
    const csv = [
      "Art,Kennzeichen,Standort,Fangdatum,Notizen",
      `${SPECIES},${code},,,`,
      `Gibt es nicht ${code},,,,`,
      "",
    ].join("\n");
    await oneAtATime(page, "import-result-d234", async () => {
      await page.goto(`${base}/collection/import`);
      await settle(page);
      await uploadCsv(page, csv);
      await checkPreview(ctx);
      await checkResult(ctx);
      await checkAnnouncement(ctx);
    });
  },
});
