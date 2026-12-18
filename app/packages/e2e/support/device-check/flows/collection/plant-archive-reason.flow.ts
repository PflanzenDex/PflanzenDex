import type { Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { boolCheck, focusCheck } from "../../check";
import { focusOf } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";
import { archiveFirstPlant } from "../../plant/archive";

// US-BES-07, issue 1977 (FX-09): on the page of an archived plant, "Grund angeben" sets a reason, the page then says "Grund: <reason>";
// with none given it says "Grund unbekannt" (P-08). The reason is written at once, so the flow reloads the page to check that the
// write was saved and not only shown, then clears it again. The archive in one tap has no reason, and restoring the plant clears
// the reason again (the database keeps one only while a plant is archived), so the cycle leaves Ben's account as it was. The
// cells share the account and archive the same plant, so one cell at a time runs the cycle (the lock of archived-plant).

const UNKNOWN = "Grund unbekannt";
const CHOICE = "verkauft";
const KNOWN = `Grund: ${CHOICE}`;
const SHORT_MS = 10_000;
const LONG_MS = 15_000;

/** Whether the text is shown on the page now (a missing text is a finding, not an error). */
async function shownText(page: Page, text: string): Promise<boolean> {
  return page
    .getByText(text, { exact: true })
    .first()
    .isVisible()
    .catch(() => false);
}

/** Opens the row of the one archived plant in the archive, which opens its page. */
async function openArchivedPlant(ctx: FlowContext): Promise<void> {
  const { page, base } = ctx;
  await page.goto(`${base}/collection?view=plants&sheet=archive`);
  const row = page.getByRole("link").filter({ hasText: "Archiviert am" }).first();
  await row.waitFor({ timeout: LONG_MS });
  await settle(page);
  await row.click();
  await page
    .getByRole("combobox", { name: "Grund angeben", exact: true })
    .waitFor({ timeout: SHORT_MS });
}

/** Restores the plant on its page, which clears the reason too; the archive then says so in place. */
async function restore(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: "Pflanze wiederherstellen", exact: true });
  if (await button.isVisible().catch(() => false)) await button.click();
  await page
    .getByText("wiederhergestellt")
    .first()
    .waitFor({ timeout: SHORT_MS })
    .catch(() => undefined);
}

/** One cycle: archive a plant, give it a reason, reload, clear the reason again, and restore the plant. */
async function cycle(ctx: FlowContext): Promise<void> {
  const { page, base } = ctx;
  await archiveFirstPlant(page, base);
  await openArchivedPlant(ctx);
  const select = page.getByRole("combobox", { name: "Grund angeben", exact: true });
  const unknown = await shownText(page, UNKNOWN);
  ctx.check(
    boolCheck(
      "reason: an archive in one tap shows Grund unbekannt",
      unknown,
      unknown ? "shown" : "missing",
    ),
  );
  try {
    await select.selectOption({ label: CHOICE });
    await page
      .getByText(KNOWN, { exact: true })
      .first()
      .waitFor({ timeout: SHORT_MS })
      .catch(() => undefined);
    const shown = await shownText(page, KNOWN);
    ctx.check(
      boolCheck(`reason: "${CHOICE}" shows ${KNOWN} at once`, shown, shown ? "shown" : "missing"),
    );
    ctx.check(focusCheck(await focusOf(page)));
    // The write is saved when the page still shows it after a reload, not only the pick of the select.
    await page.reload();
    await page
      .getByText(KNOWN, { exact: true })
      .first()
      .waitFor({ timeout: LONG_MS })
      .catch(() => undefined);
    const saved = await shownText(page, KNOWN);
    ctx.check(
      boolCheck(
        `reason: ${KNOWN} is saved (still shown after a reload)`,
        saved,
        saved ? "saved" : "lost on reload",
      ),
    );
    await ctx.shot("reason");
    await page
      .getByRole("combobox", { name: "Grund angeben", exact: true })
      .selectOption({ value: "" });
    await page
      .getByText(UNKNOWN, { exact: true })
      .first()
      .waitFor({ timeout: SHORT_MS })
      .catch(() => undefined);
    const cleared = await shownText(page, UNKNOWN);
    ctx.check(
      boolCheck(
        "reason: an empty pick clears it, and Grund unbekannt shows again",
        cleared,
        cleared ? "shown" : "missing",
      ),
    );
  } finally {
    // The plant goes back to the collection even when a check above threw, so the seed stays valid.
    await restore(page);
  }
}

export default defineFlow({
  name: "plant-archive-reason",
  title:
    "On an archived plant, Grund angeben sets a reason; none shows Grund unbekannt (US-BES-07, FX-09)",
  screen: "collection-view-plants-sheet-archive",
  async run(ctx) {
    await oneAtATime(ctx.page, "archived-plant", () => cycle(ctx));
  },
});
