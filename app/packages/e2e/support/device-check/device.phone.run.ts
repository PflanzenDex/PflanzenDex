import type { Browser, Page } from "@playwright/test";
import { applyScreenWrites } from "../display/one-screen/fit.expect";
import type { Screen } from "../display/one-screen/register";
import { boolCheck } from "./check";
import { judgeCell, type RunEnv } from "./check.run";
import { applyPageSettings, signInOnPage } from "./device.open";
import { connectPhone, onlineShim, setNightMode, type PhoneSession } from "./device.phone";
import { titleOf, type Cell } from "./device";
import type { Flow } from "./flow";
import { runDirOf, skippedCell, writeCell, type CellRecord } from "./report.cells";
import { failureOf } from "./report.render";

// The cells of the attached phone (US-DEV-01, issue 2504; local only): each cell gets its own Chrome connection, a tab, the sign-in
// of its account and the judgement. The spec resolves the screen and the flow of each cell; this file does the phone part.

/** One phone cell with what it opens: its screen, and its flow when it is one. */
export interface PhonePlan {
  cell: Cell;
  screen: Screen;
  flow: Flow | undefined;
}

/**
 * The script of an account switch: the first document of the tab clears the local storage of its origin once. A script of the
 * page, not an evaluate after a navigation, which would race the redirect to the sign-in (the context is destroyed then).
 */
const CLEAR_ONCE = `(() => {
  if (sessionStorage.getItem("device-check-cleared") !== null) return;
  localStorage.clear();
  sessionStorage.setItem("device-check-cleared", "1");
})();`;

/**
 * Whether a cell starts from an empty session (issue 2703): when the screen's account is not the one the phone is signed in as.
 * A signed-out screen (`anon`) counts as an account: after a named account it clears the session, so it never runs on the old
 * sign-in. `signedAccount` is "" at the start of a run (unknown: the phone may hold a session of an earlier run), which clears.
 */
export function needsFreshSession(screenAccount: string, signedAccount: string): boolean {
  return screenAccount !== signedAccount;
}

/**
 * A fresh tab of the phone's Chrome for one cell: the navigator.onLine shim first (PF-040), then the text size and the media.
 * With `switching`, the cookies of the context go first and the tab clears its local storage once (a new account, no old session).
 */
async function newPhonePage(browser: Browser, cell: Cell, switching: boolean): Promise<Page> {
  const context = browser.contexts()[0] ?? (await browser.newContext());
  if (switching) await context.clearCookies();
  const page = await context.newPage();
  if (switching) await page.addInitScript(CLEAR_ONCE);
  await onlineShim(page);
  await applyPageSettings(page, cell, false);
  return page;
}

/**
 * What one phone cell runs on: the phone, the web origin, the API origin (the phone reaches both over `adb reverse`) and the
 * account the phone is signed in as.
 */
interface PhoneRun {
  session: PhoneSession;
  base: string;
  api: string;
  signed: { account: string };
}

/** `PhoneRun` and the connected Chrome of one cell. */
interface PhoneAt extends PhoneRun {
  browser: Browser;
}

/** The judgement of one phone cell on its tab: the sign-in of its account, then the checks. */
async function judgeOnPhone(at: PhoneAt, plan: PhonePlan): Promise<CellRecord> {
  const { browser, session, base, api, signed } = at;
  const { cell, screen, flow } = plan;
  // The phone keeps its cookies and tokens between cells: a new account, or a signed-out screen after one, starts from an empty
  // session (issue 2703).
  const switching = needsFreshSession(screen.account, signed.account);
  const page = await newPhonePage(browser, cell, switching);
  try {
    // The phone answers the refused write of a screen in the browser too: it never reaches the API (issue 2676).
    await applyScreenWrites(page.context(), screen, api);
    if (switching) signed.account = screen.account;
    await signInOnPage(page, base, screen.account);
    const online = await page.evaluate(() => navigator.onLine);
    // A cell is what its name says: the phone must report the theme of the cell, or the cell fails with that reason (issue 2703).
    const dark = await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches);
    // A second browser context is not available on the phone: a flow that needs another account's session fails its own check.
    const env: RunEnv = { browser, base, runDir: runDirOf(), signedIn: async () => undefined };
    return await judgeCell({
      page,
      env,
      cell,
      screen,
      ...(flow ? { flow } : {}),
      device: { label: "Real phone", model: session.model, width: 0, height: 0 },
      extra: [
        boolCheck(
          "online: navigator.onLine is true (PF-040)",
          online,
          `navigator.onLine ${online}`,
        ),
        boolCheck(
          `theme: the phone shows the ${cell.theme} theme of the cell`,
          dark === (cell.theme === "dark"),
          `prefers-color-scheme dark ${dark}`,
        ),
      ],
    });
  } finally {
    await page.close().catch(() => undefined);
  }
}

/**
 * One phone cell on its own Chrome connection: the night mode of its theme, the connection, the judgement, then the disconnect.
 * A Chrome that is not reachable makes this cell skipped with the reason (US-DEV-01, P-10); the next cell tries again.
 */
async function phoneCell(run: PhoneRun, plan: PhonePlan): Promise<CellRecord> {
  await setNightMode(run.session.serial, plan.cell.theme === "dark");
  let browser: Browser;
  try {
    browser = await connectPhone();
  } catch (error) {
    const why = (error as Error).message.split("\n")[0];
    return skippedCell(
      plan.cell,
      `Chrome on the phone is not reachable over the DevTools socket (${why}): open Chrome on the phone and run again`,
    );
  }
  try {
    return await judgeOnPhone({ ...run, browser }, plan);
  } finally {
    // Disconnects; the phone's Chrome keeps running.
    await browser.close().catch(() => undefined);
  }
}

/** Judges the phone cells in turn; writes each record and returns the failing cells by name. */
export async function runPhoneCells(
  session: PhoneSession,
  plans: readonly PhonePlan[],
  base: string,
  api: string,
): Promise<string[]> {
  const failures: string[] = [];
  const run: PhoneRun = { session, base, api, signed: { account: "" } };
  for (const plan of plans) {
    const record = await phoneCell(run, plan);
    writeCell(runDirOf(), record);
    if (record.status !== "pass" && record.status !== "skipped")
      failures.push(`${titleOf(plan.cell)}: ${failureOf(record)}`);
  }
  return failures;
}
