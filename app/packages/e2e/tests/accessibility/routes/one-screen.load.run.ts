import { mkdirSync } from "node:fs";
import { expect, type Browser, type Page } from "@playwright/test";
import type { Cell, Device, Theme } from "../../../support/device-check/device";
import { contextOptionsOf } from "../../../support/device-check/device.open";
import { act, locatorOf, settle } from "../../../support/display/one-screen/fit";
import { watchLoads } from "../../../support/display/one-screen/fit.settle";
import { shiftProbe, type StorageState } from "../../../support/display/one-screen/fit.shift";
import type { Shift } from "../../../support/display/one-screen/judge.shift";
import type { Screen, Step } from "../../../support/display/one-screen/register";
import { WEB } from "../../../support/display/one-screen/sign-in";
import {
  LOADING_LINE_MS,
  type LoadAt,
  type LoadCase,
  type ShiftDetail,
} from "./one-screen.load.cases";
import {
  holdReads,
  insertProbe,
  loadProbe,
  settleLoad,
  shiftDetailProbe,
  sheetProbe,
  throttle,
  trace,
  type Hold,
} from "./one-screen.load.hold";
import { SKELETON, snapshot, type Snapshot } from "./one-screen.load.snapshot";

/** What one held load produced: the shifts of the whole load, and what the page looked like while the data was held. */
export interface HeldLoad {
  shifts: Shift[];
  snapshots: Snapshot[];
  /** The time (ms of the page clock) from which the shifts belong to the view: when its sheet opened, 0 for a page (`shiftsOfView`). */
  from: number;
  /** The view is a sheet (it opens by its address) and not a page. */
  sheet: boolean;
  /** When the skeleton, the box of the quiet line and the line first showed (ms of the page clock). */
  at: LoadAt;
  /** The layout shifts with the boxes that moved and whether they stand in the dialog: `detail[i]` is `shifts[i]`. */
  detail: ShiftDetail[];
  /** When the dialog, the first line box and the first quiet line stood in the document, with where. */
  log: unknown[];
}

export interface Target {
  browser: Browser;
  state: StorageState;
  api: string;
  screen: Screen;
  load: LoadCase;
  device: Device;
  theme: Theme;
}

const cellOf = (t: Target): Cell => ({
  kind: "screen",
  id: t.screen.id,
  screen: t.screen.id,
  device: t.device.id,
  theme: t.theme,
  text: "100",
  forced: false,
});

async function shoot(page: Page, t: Target, phase: string): Promise<void> {
  const dir = process.env["LOAD_SHOTS_DIR"];
  if (!dir) return;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the shots folder that the tester names, a scratch folder
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${t.screen.id}-${t.device.id}-${t.theme}-${phase}.png` });
}

const STEP_WAIT_MS = 30_000;

const isSheet = (t: Target): boolean =>
  !t.load.byStep && (t.screen.kind === "sheet" || t.screen.kind === "card-row");

// A step over the slow line: a click waits longer for its target to show and to stand still than the 8 s of the other checks.
async function slowAct(page: Page, step: Step): Promise<void> {
  if (step.key !== undefined || step.select !== undefined || step.loaded !== undefined)
    return act(page, step);
  await locatorOf(page, step).click({ timeout: STEP_WAIT_MS });
}

// Opens the view: its page, then (a pushed page) the steps of the register entry up to the last, and arms the hold. A sheet opens
// by its address; a pushed page opens by the last step, which is taken after the hold is armed.
async function openView(page: Page, t: Target, hold: Hold, name: string): Promise<void> {
  const { screen, load } = t;
  const steps = screen.steps ?? [];
  trace(name, "goto");
  // For the steps `loaded`; the register's `hold` is not set up here, the load check holds its own reads.
  await watchLoads(page);
  await page.goto(WEB + screen.path, { timeout: 60_000 });
  trace(name, "loaded page");
  if (load.byStep) {
    await settle(page);
    for (const step of steps.slice(0, -1)) {
      await slowAct(page, step);
      await settle(page);
    }
  }
  hold.arm();
  trace(name, "armed");
  const last = steps.at(-1);
  if (load.byStep && last) await slowAct(page, last);
}

// The moment of the first look at a held view: its skeleton is there. A view that fills its values in place (`inPlace`) has
// none, so the first look waits until the rest of the view, which is not held, has arrived and stands still.
async function firstLook(page: Page, t: Target, open: { name: string; sheet: boolean }) {
  if (t.load.inPlace) return settleLoad(page, open.name);
  await page
    .locator(`${open.sheet ? '[role="dialog"]' : "main"} ${SKELETON}`)
    .first()
    .waitFor({ state: "visible", timeout: 5000 })
    .catch(() => undefined);
}

// Looks at the view while its data is held (at once, after 1 s), lets the data through and waits until the view is quiet.
async function watch(
  page: Page,
  t: Target,
  open: { hold: Hold; name: string; sheet: boolean },
): Promise<HeldLoad> {
  const { hold, name, sheet } = open;
  // The view is open when it has asked for its data: the data is held, so it shows what it shows while it waits.
  await expect
    .poll(() => hold.count(), { timeout: 60_000, message: name, intervals: [50] })
    .toBeGreaterThan(0);
  const opened = Date.now();
  trace(name, `held ${hold.count()}`);
  const blocks = t.load.inPlace?.blocks;
  await firstLook(page, t, { name, sheet });
  const snapshots = [await snapshot(page, "open", sheet, blocks)];
  await shoot(page, t, "held-open");
  await page.waitForTimeout(Math.max(0, opened + LOADING_LINE_MS + 600 - Date.now()));
  snapshots.push(await snapshot(page, "after 1 s", sheet, blocks));
  await shoot(page, t, "held-slow");
  trace(name, "release");
  hold.release();
  await settleLoad(page, name);
  snapshots.push(await snapshot(page, "loaded", sheet, blocks));
  await shoot(page, t, "loaded");
  const shifts = await page.evaluate(
    () => (window as unknown as { __shifts?: Shift[] }).__shifts ?? [],
  );
  const from = sheet
    ? await page.evaluate(() => (window as unknown as { __sheetAt?: number }).__sheetAt ?? 0)
    : 0;
  const at = await page.evaluate(() => (window as unknown as { __loadAt?: LoadAt }).__loadAt ?? {});
  const detail = await page.evaluate(
    () => (window as unknown as { __shiftDetail?: ShiftDetail[] }).__shiftDetail ?? [],
  );
  const log = await page.evaluate(
    () => (window as unknown as { __loadLog?: unknown[] }).__loadLog ?? [],
  );
  return { shifts, snapshots, from, sheet, at, detail, log };
}

/** One cold load of a view with its data held: open it, look while it waits, let the data through, wait until it is quiet. */
export async function heldLoad(t: Target): Promise<HeldLoad> {
  const name = `${t.screen.id} on ${t.device.id}`;
  const context = await t.browser.newContext({
    ...contextOptionsOf(t.device, cellOf(t), t.state),
    // Reduced motion, as in the layout-shift check: a sheet ends its slide at once, so the whole move counts.
    reducedMotion: "reduce",
  });
  try {
    await context.addInitScript(shiftProbe);
    await context.addInitScript(shiftDetailProbe);
    await context.addInitScript(sheetProbe);
    await context.addInitScript(insertProbe);
    await context.addInitScript(loadProbe, isSheet(t) ? '[role="dialog"]' : "main");
    const hold = await holdReads(context, t.api, t.load.held, t.load.answer);
    trace(name, "context");
    const page = await context.newPage();
    page.on("dialog", (dialog) => void dialog.dismiss().catch(() => undefined));
    await throttle(page);
    await openView(page, t, hold, name);
    return await watch(page, t, { hold, name, sheet: isSheet(t) });
  } finally {
    await context.close();
  }
}
