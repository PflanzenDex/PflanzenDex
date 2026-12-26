import { expect } from "@playwright/test";
import { WEB, test } from "../../../support/display/one-screen/sign-in";
import { readBaseline, saveResults } from "../../../support/display/reporter";
import { openScreen } from "../../../support/display/one-screen/fit";
import { applyScreenWrites, checkExpect } from "../../../support/display/one-screen/fit.expect";
import { idsFromEnv, screensOf } from "../../../support/display/one-screen/register";
import { sizesOf } from "../../../support/display/one-screen/register.check";
import { activeSizeSet } from "../../../support/display/selection/size-set";
import { measureAll } from "./one-screen.measure";
import { laterChecks } from "./one-screen.checks";
import { judgeScreen, lostScreen } from "../../../support/display/one-screen/baseline";

// US-QS-15, DS-58, QG-U8 (issue 1137): every screen of the register fits at every size; opened once, resized through the
// sizes, writes aborted. `make one-screen`, or one shard of the CI job of both UI gates (`make ui-gates`, US-QG-01); the
// project "one-screen" is not part of `make e2e`.
const API = `http://localhost:${process.env["E2E_API_PORT"] ?? "3000"}`;
const WRITE = process.env["ONE_SCREEN_WRITE"] === "1";

// SCREEN of make one-screen (issue 1608) and SHARD of make ui-gates (US-QG-01): a partial run writes no baseline. Make
// refuses SCREEN with SHARD first; the register refuses it too.
const ONLY = process.env["ONE_SCREEN_ONLY"] ?? "";
const SHARD = process.env["ONE_SCREEN_SHARD"] ?? "";
if (ONLY && (WRITE || SHARD))
  throw new Error("one-screen: SCREEN is a partial run: no baseline write, no shard");
if (SHARD && WRITE) throw new Error("one-screen: SHARD is a partial run: no baseline write");
const SELECTED = screensOf(ONLY, SHARD);
// US-QG-02 (issue 2666): a write needs the whole register at every size: a partial size set or selection never writes.
const SIZE_SET = activeSizeSet();
if (WRITE && (SIZE_SET !== "all" || idsFromEnv().length > 0))
  throw new Error(`one-screen: a partial run (ONE_SCREEN_SIZES=${SIZE_SET}): no baseline write`);

test.describe.configure({ mode: "parallel", timeout: 150_000 });

test.describe("US-QS-15 every screen fits the window (QG-U8)", () => {
  for (const screen of SELECTED) {
    const none = sizesOf(screen).length === 0;
    test(`US-QS-15 one screen: ${screen.id}`, async ({ browser, states }) => {
      // No size of the set applies to this screen: nothing is measured and no results file is written (US-QG-02).
      test.skip(none, `${screen.id}: ONE_SCREEN_SIZES=${SIZE_SET} names none of its sizes`);
      const storageState = await states(screen.account);
      const context = await browser.newContext({
        locale: "de-DE",
        colorScheme: "light",
        viewport: { width: 390, height: 844 },
        ...(storageState ? { storageState } : {}),
      });
      await context.route(`${API}/**`, (route) =>
        route.request().method() === "GET" ? route.continue() : route.abort(),
      );
      await applyScreenWrites(context, screen, API);
      const page = await context.newPage();
      page.on("dialog", (dialog) => void dialog.dismiss().catch(() => undefined));
      try {
        await openScreen(page, WEB, screen);
        await checkExpect(page, screen);
        const results = await measureAll(page, screen);
        const lost = lostScreen(WEB + screen.path, page.url());
        if (lost) throw new Error(`${screen.id}: ${lost}`);
        saveResults(screen.id, results);
        if (!WRITE)
          expect(judgeScreen(results, readBaseline(), Boolean(screen.unstable)), screen.id).toEqual(
            [],
          );
      } finally {
        await context.close();
      }
    });
  }
});

laterChecks(SELECTED, API, WRITE); // the layout shift (US-QS-14) and the navigation (US-QS-32)
