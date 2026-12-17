import type { Locator, Page } from "@playwright/test";
import { boolCheck, liveCheck, toastCheck } from "../../check";
import { liveTextsOf, shownCheck, shownWithin, toastCountOf } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";

// US-ONB-03 (issue 2927): the style "Ich verwalte viel, zeig mir alles" opens every function at once, says so, and offers
// "Rückgängig: Alles offen" for 8 s. Undo puts back the style the keeper had before ("few") and deletes exactly the unlock
// rows of that switch, so the functions lock again. The screen is account test on /today/locked. The seed sets test to
// "few" on every run (accounts/anna.ts), so a run starts there and ends there with no unlock row of its own left behind.
// The run takes the undo inside its window: a run that lets the window pass leaves the rows, and no later switch to "many"
// offers the undo again (a switch back deletes nothing), so the next run could not offer it either. A run where no undo is
// offered is a failure, not a skip.

const ROW = /^Wie nutzt du die App\?/;
const SELECT = "Wie nutzt du die App?";
const LINE = "Alles ist jetzt offen.";
const UNDO = "Rückgängig: Alles offen";
const SHOW_MS = 10_000;
const READ_MS = 2_000;
const STILL_MS = 5_000;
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

/**
 * The switch to "many" from "few": the undo is offered with the line, and it is still on screen after STILL_MS, so the
 * window is not shorter than that. Returns the instant of the switch, for the undo's measure.
 */
async function offerRound(
  ctx: FlowContext,
  select: Locator,
  undo: Locator,
  line: Locator,
): Promise<number> {
  const { page } = ctx;
  const offeredAt = Date.now();
  await select.selectOption("many", { timeout: SHOW_MS });
  ctx.check(await shownCheck("switch to many: Rückgängig is offered", undo, SHOW_MS));
  ctx.check(await shownCheck("switch to many: the line says everything is open", line, SHOW_MS));
  ctx.check(liveCheck(await liveTextsOf(page), LINE));
  ctx.check(toastCheck(await toastCountOf(page)));
  await ctx.shot("offered");
  await page.waitForTimeout(STILL_MS);
  const still = await shownWithin(undo, READ_MS);
  ctx.check(
    boolCheck("undo window: Rückgängig is still shown after 5 s", still, still ? "shown" : "gone"),
  );
  return offeredAt;
}

/**
 * The undo, taken inside the window: the rows of the switch go, "few" is stored again, and the button goes. The click
 * lands only while the button is on screen, so a click that is refused fails the check by name.
 */
async function takeUndo(ctx: FlowContext, select: Locator, undo: Locator, offeredAt: number) {
  const { page } = ctx;
  const clicked = await undo.click({ timeout: STILL_MS }).then(
    () => true,
    () => false,
  );
  const elapsed = Date.now() - offeredAt;
  ctx.check(
    boolCheck(
      "undo: Rückgängig is taken inside the window",
      clicked && elapsed <= WINDOW_MAX_MS,
      clicked ? `${elapsed} ms after the offer` : "not clickable",
    ),
  );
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
  screen: "today-locked",
  async run(ctx) {
    const { page, base } = ctx;
    // The settings are one page load away from /today/locked, signed in as the same account.
    await page.goto(`${base}/account/settings`);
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

    // "many" opens only what is locked: a switch to it from "few" is the one that offers the undo, and a run starts at "few".
    if ((await select.inputValue({ timeout: READ_MS })) !== "few") {
      await select.selectOption("few", { timeout: SHOW_MS });
      await savedAs(page, select, "few", SHOW_MS);
    }
    const offeredAt = await offerRound(ctx, select, undo, line);
    await takeUndo(ctx, select, undo, offeredAt);
  },
});
