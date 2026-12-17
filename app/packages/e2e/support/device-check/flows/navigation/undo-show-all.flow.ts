import type { Locator, Page } from "@playwright/test";
import { boolCheck, liveCheck, toastCheck } from "../../check";
import { liveTextsOf, shownCheck, shownWithin, toastCountOf } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";

// US-ONB-03 (issue 2927): the style "Ich verwalte viel, zeig mir alles" opens every function at once, says so, and offers
// "Rückgängig: Alles offen" for 8 s; the line stays afterwards. Undo puts back the style the keeper had before ("few"), and the
// functions lock again. The account of the screen starts as "many" (the seed), so the run ends as it began.
// An account with nothing locked under "few" has no undo to take back: the run then stops with a seed gap (an error cell).

const ROW = /^Wie nutzt du die App\?/;
const SELECT = "Wie nutzt du die App?";
const LINE = "Alles ist jetzt offen.";
const FEW_OPEN = "Was offen ist, bleibt offen. Weitere Hinweise kommen nicht mehr.";
const SEED_GAP =
  "seed gap: no function is locked under few for this account, so a switch to many opens nothing and offers no undo; the undo needs an account with a locked function (screens.json)";
const UNDO = "Rückgängig: Alles offen";
const SHOW_MS = 10_000;
const READ_MS = 2_000;
const WINDOW_MIN_MS = 7_000;
const WINDOW_MAX_MS = 10_000;

type Style = "few" | "many";

/** Waits until the select holds `style` and no save runs (`aria-disabled` is off); false when it does not within `ms`. */
async function savedAs(page: Page, select: Locator, style: Style, ms: number): Promise<boolean> {
  const until = Date.now() + ms;
  for (;;) {
    const saving = (await select.getAttribute("aria-disabled", { timeout: READ_MS })) !== null;
    if (!saving && (await select.inputValue({ timeout: READ_MS })) === style) return true;
    if (Date.now() >= until) return false;
    await page.waitForTimeout(200);
  }
}

/** After a switch to "few" the line reads "what is open stays open" only when no function is locked (the app reads the lock count). */
async function nothingLocked(page: Page): Promise<boolean> {
  return shownWithin(page.getByText(FEW_OPEN, { exact: true }), SHOW_MS);
}

/** The switch to "many": the undo is offered, the line says so once, and the undo goes after its window; the line stays. */
async function offerRound(ctx: FlowContext, select: Locator, undo: Locator, line: Locator) {
  const { page } = ctx;
  await select.selectOption("many", { timeout: SHOW_MS });
  ctx.check(await shownCheck("switch to many: Rückgängig is offered", undo, SHOW_MS));
  ctx.check(await shownCheck("switch to many: the line says everything is open", line, SHOW_MS));
  ctx.check(liveCheck(await liveTextsOf(page), LINE));
  ctx.check(toastCheck(await toastCountOf(page)));
  await ctx.shot("offered");
  const started = Date.now();
  const gone = await undo.waitFor({ state: "detached", timeout: 15_000 }).then(
    () => true,
    () => false,
  );
  const elapsed = Date.now() - started;
  ctx.check(
    boolCheck(
      "undo window: Rückgängig goes after about 8 s",
      gone && elapsed >= WINDOW_MIN_MS && elapsed <= WINDOW_MAX_MS,
      `${elapsed} ms`,
    ),
  );
  ctx.check(await shownCheck("after the window: the line stays", line, SHOW_MS));
}

/** The undo: "few" first, then "many" (offered again), the undo button puts "few" back and the button goes. */
async function undoRound(ctx: FlowContext, select: Locator, undo: Locator) {
  const { page } = ctx;
  await select.selectOption("few", { timeout: SHOW_MS });
  await savedAs(page, select, "few", SHOW_MS);
  await select.selectOption("many", { timeout: SHOW_MS });
  ctx.check(await shownCheck("switch to many again: Rückgängig is offered", undo, SHOW_MS));
  if ((await undo.count()) > 0) await undo.first().click({ timeout: SHOW_MS });
  const back = await savedAs(page, select, "few", SHOW_MS);
  const now = await select.inputValue({ timeout: READ_MS }).catch(() => "unreadable");
  ctx.check(boolCheck("undo: the earlier style is back", back, `select ${now}`));
  const removed = await undo.waitFor({ state: "detached", timeout: SHOW_MS }).then(
    () => true,
    () => false,
  );
  ctx.check(boolCheck("undo: Rückgängig is gone", removed, removed ? "gone" : "still shown"));
  await ctx.shot("undone");
}

export default defineFlow({
  name: "undo-show-all",
  title:
    "Showing everything offers Rückgängig for 8 s, and undo puts back the earlier style (US-ONB-03, issue 2927)",
  screen: "account-settings",
  async run(ctx) {
    const { page } = ctx;
    // The style is a layer of the settings list: its row opens the layer that holds the select (`?sheet=style`).
    const row = page.getByRole("button", { name: ROW }).first();
    const listed = await shownWithin(row, SHOW_MS);
    ctx.check(
      boolCheck(
        "settings: the row Wie nutzt du die App? is listed",
        listed,
        listed ? "shown" : "not shown",
      ),
    );
    if (!listed) return;
    await row.click({ timeout: SHOW_MS });

    const select = page.getByRole("combobox", { name: SELECT, exact: true });
    const undo = page.getByRole("button", { name: UNDO, exact: true });
    const line = page.getByText(LINE, { exact: true });
    const layer = await shownWithin(select, SHOW_MS);
    ctx.check(boolCheck("layer: the style select is shown", layer, layer ? "shown" : "not shown"));
    if (!layer) return;

    // "many" opens only what is locked: a switch to it from "few" is the one that offers the undo.
    if ((await select.inputValue({ timeout: READ_MS })) !== "few") {
      await select.selectOption("few", { timeout: SHOW_MS });
      await savedAs(page, select, "few", SHOW_MS);
      if (await nothingLocked(page)) {
        // The seed is put back before the stop, so the account ends as it began.
        await select.selectOption("many", { timeout: SHOW_MS });
        await savedAs(page, select, "many", SHOW_MS);
        throw new Error(SEED_GAP);
      }
    }
    await offerRound(ctx, select, undo, line);
    await undoRound(ctx, select, undo);

    // The account ends as the seed has it: "many".
    await select.selectOption("many", { timeout: SHOW_MS });
    await savedAs(page, select, "many", SHOW_MS);
  },
});
