import { expect, type Page, type Request } from "@playwright/test";
import type { Hold } from "./register.types";

// The settle before a measure (US-QG-01, issue 2429, E-30; the rule of ADR 0010): split from fit.ts to stay under the file limit.
// Called by openScreen and by the one-screen and a11y-routes specs; its browser self-test is tests/accessibility/routes/one-screen.settle.ts.

// Quiet time of the DOM before a measure: the rule of ADR 0010 (250 ms), replacing the fixed 400 ms and 900 ms pauses (issue 2429).
const QUIET_MS = 250;
// A page that never settles (a clock, a loader that keeps mutating) is measured as it is after this long, never waited for longer.
const SETTLE_CAP_MS = 4000;

/**
 * Waits until the page is ready to be measured (US-QG-01, issue 2429, E-30): the network is idle, nothing is busy, the web fonts
 * are loaded, no finite CSS animation runs (a layer slides in with a 500 ms CSS animation and no DOM change, Vaul's
 * slideFromBottom) and the DOM has been quiet for QUIET_MS. An endless animation (a spinner) is not waited for. `pause` adds a
 * fixed wait; the measures pass none (the sign-in keeps its own pause).
 */
export async function settle(page: Page, pause = 0): Promise<void> {
  await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => undefined);
  await page
    .waitForFunction(() => !document.querySelector("[aria-busy='true']"), null, { timeout: 5000 })
    .catch(() => undefined);
  await page
    .evaluate(
      async ({ quietMs, capMs }) => {
        await document.fonts.ready;
        const started = performance.now();
        let last = started;
        const observer = new MutationObserver(() => {
          last = performance.now();
        });
        // The root, not the body: a page can have no body (the Keycloak registration page), and observing null throws.
        observer.observe(document.documentElement, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
        // A finite animation or transition that runs keeps the clock of the quiet time at zero.
        const finiteRunning = () =>
          document.getAnimations().some((a) => {
            if (a.playState !== "running") return false;
            const end = a.effect?.getComputedTiming().endTime;
            return typeof end === "number" && Number.isFinite(end);
          });
        await new Promise<void>((resolve) => {
          const timer = setInterval(() => {
            const now = performance.now();
            if (finiteRunning()) last = now;
            if (now - last >= quietMs || now - started >= capMs) {
              clearInterval(timer);
              resolve();
            }
          }, 25);
        });
        observer.disconnect();
      },
      { quietMs: QUIET_MS, capMs: SETTLE_CAP_MS },
    )
    .catch((error: Error) => {
      // A page that navigates while it settles (a redirect to the sign-in) destroys its context: the lost-screen check after the
      // settle names that page. Any other error is raised.
      if (!String(error).includes("Execution context was destroyed")) throw error;
    });
  if (pause > 0) await page.waitForTimeout(pause);
}

// What an address with `?sheet=` shows once the page has read its data: the sheet, or the notice of the frame that says why none
// opens (layer-host.tsx holds that notice for 1.5 s while a layer may still register, SG-STATE-02). The facts of the navigation
// check read the same two.
const SHEET_OR_NOTICE = "[role=dialog], [role=alertdialog], [data-sheet-notice]";
// A sheet that opens later than this is read as it is, with no sheet: the judge names it (empty-address), never a longer wait.
const SHEET_WAIT_MS = 8000;

/**
 * After `settle`, for an address that names a sheet (`?sheet=`): waits until the sheet is open or the frame says why it is not
 * (US-QS-32, issue 1889). On a slow shard a cold page is quiet (no request, no DOM change) while its scripts still run, so `settle`
 * can return before the page asks for the data of the sheet: three sheet screens read "no sheet opens" in one run, and passed on a
 * retry. `address` defaults to the page's own, `timeout` to SHEET_WAIT_MS. An address without a sheet is not waited for.
 */
export async function settleSheet(
  page: Page,
  address: string = page.url(),
  timeout: number = SHEET_WAIT_MS,
): Promise<void> {
  if (!new URL(address, "http://localhost").searchParams.has("sheet")) return;
  const shown = page.locator(SHEET_OR_NOTICE).filter({ visible: true }).first();
  if (await shown.isVisible()) return;
  const opened = await shown.waitFor({ state: "visible", timeout }).then(
    () => true,
    () => false,
  );
  // The sheet slides in (a finite CSS animation) and its data may still load: settle again, as before the first read.
  if (opened) await settle(page);
}

/**
 * Returns at once when `ready` holds; else polls it for at most `timeout` and settles again when it came (US-QS-15, issue 3271).
 * `settle` can return before the page has started its requests (`networkidle` is a one-time load state), so what a check needs is
 * waited for. Returns whether it came. What never comes is not raised here: the caller judges it.
 */
export async function settleWhenShown(
  page: Page,
  ready: () => Promise<boolean>,
  timeout: number,
): Promise<boolean> {
  if (await ready()) return true;
  const came = await expect
    .poll(ready, { timeout })
    .toBe(true)
    .then(
      () => true,
      () => false,
    );
  // What came late may still load: settle again, as before the first read.
  if (came) await settle(page);
  return came;
}

// The longest a step `loaded` waits for its load (an answer or a file over a slow line).
const LOAD_WAIT_MS = 30_000;
// The folder of the hashed files of the build that the UI gates serve (`vite preview`).
const BUILD_FILES = "/assets/";

// The addresses that each page has loaded since `watchLoads`. Kept here and not read from the page: its own list of loads
// (performance entries) keeps only the first 250, fewer than one start of the app.
const loadsOf = new WeakMap<Page, string[]>();

/** Waits until the page has loaded an address that holds `part` (the step `loaded`); a load before the call counts too. */
export async function waitUntilLoaded(page: Page, part: string): Promise<void> {
  const loads = loadsOf.get(page);
  if (!loads) throw new Error("the page was opened without watchLoads");
  await expect
    .poll(() => loads.some((url) => url.includes(part)), { timeout: LOAD_WAIT_MS })
    .toBe(true);
}

/**
 * Call it before the page opens (US-ONB-07, issue 3275): records what the page loads, for the step `loaded`, and sets up the
 * register's `hold` of a screen. A held request goes on once the named file has loaded and no other file of the build is on its
 * way (a file runs only with the files that it imports). Without that file the request never goes on, and the screen's `expect`
 * names what is missing (P-10).
 */
export async function watchLoads(page: Page, hold?: Hold): Promise<void> {
  const loads: string[] = [];
  loadsOf.set(page, loads);
  page.on("requestfinished", (request) => loads.push(request.url()));
  if (!hold) return;
  const coming = new Set<Request>();
  let came = false;
  let release = (): void => undefined;
  const loaded = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ended = (request: Request) => {
    coming.delete(request);
    came ||= request.url().includes(hold.until);
    if (came && coming.size === 0) release();
  };
  page.on("request", (request) => {
    if (request.url().includes(BUILD_FILES)) coming.add(request);
  });
  page.on("requestfinished", ended);
  page.on("requestfailed", ended);
  await page.route(
    (url) => url.href.includes(hold.request),
    async (route) => {
      await loaded;
      await route.fallback();
    },
  );
}
