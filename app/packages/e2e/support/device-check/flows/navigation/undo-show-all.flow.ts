import { mkdir, rename, rmdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
// Issue 2937 (round 5): the cells of one run share account test and run in parallel. A second cell that switches to "many"
// while the first one's rows exist opens nothing and offers no undo. So the flow holds a lock for its whole run: the undo
// cells go one after another, whatever DEVICE_CHECK_WORKERS is.

const ROW = /^Wie nutzt du die App\?/;
const SELECT = "Wie nutzt du die App?";
const LINE = "Alles ist jetzt offen.";
const UNDO = "Rückgängig: Alles offen";
const SHOW_MS = 10_000;
const READ_MS = 2_000;
const STILL_MS = 5_000;
const WINDOW_MAX_MS = 10_000;

// The lock is a directory in the OS temp folder (mkdir is atomic). A lock older than LOCK_STALE_MS belongs to a cell that was
// stopped before it released the lock, and it is moved away. A cell waits at most LOCK_WAIT_MS, under the test timeout.
const LOCK_DIR = join(tmpdir(), "pflanzendex-device-check-undo-show-all.lock");
const LOCK_WAIT_MS = 150_000;
const LOCK_STALE_MS = 120_000;
const LOCK_RETRY_MS = 250;

type Style = "few" | "many";

async function breakStaleLock(): Promise<void> {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the lock directory of the undo cells, this module only
  const age = await stat(LOCK_DIR).then(
    (s) => Date.now() - s.mtimeMs,
    () => 0,
  );
  if (age <= LOCK_STALE_MS) return;
  // rename is atomic: of the cells that see the stale lock, one moves it away and the others find it gone.
  const moved = `${LOCK_DIR}.stale-${process.pid}-${Date.now()}`;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the same lock directory, moved aside
  const renamed = await rename(LOCK_DIR, moved).then(
    () => true,
    () => false,
  );
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the moved lock directory, empty, removed here
  if (renamed) await rmdir(moved);
}

/** Runs `body` while no other undo cell of this machine does. The lock is released in `finally`. */
async function withStyleLock<T>(body: () => Promise<T>): Promise<T> {
  const until = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the lock directory of the undo cells, this module only
      await mkdir(LOCK_DIR);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    await breakStaleLock();
    if (Date.now() >= until) {
      throw new Error(
        `device-check: undo-show-all waited ${LOCK_WAIT_MS / 1000} s for the lock ${LOCK_DIR}, held by another cell`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, LOCK_RETRY_MS));
  }
  try {
    return await body();
  } finally {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the lock directory of the undo cells, released here
    await rmdir(LOCK_DIR);
  }
}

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

/** One undo cell: opens the style layer of the settings, switches to "many", and takes the undo. */
async function switchAndUndo(ctx: FlowContext): Promise<void> {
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
}

export default defineFlow({
  name: "undo-show-all",
  title:
    "Showing everything offers Rückgängig for 8 s, and undo puts back the earlier style (US-ONB-03, issue 2927)",
  screen: "today-locked",
  run: (ctx) => withStyleLock(() => switchAndUndo(ctx)),
});
