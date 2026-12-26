import { expect, type Browser, type BrowserContext } from "@playwright/test";
import { WEB, test } from "../../../support/display/one-screen/sign-in";
import { openScreen, settle } from "../../../support/display/one-screen/fit";
import { settleSheet } from "../../../support/display/one-screen/fit.settle";
import { applyScreenWrites } from "../../../support/display/one-screen/fit.expect";
import { navigationOf } from "../../../support/display/one-screen/register.check";
import type { Screen } from "../../../support/display/one-screen/register";
import { activeSizeSet } from "../../../support/display/selection/size-set";
import { movesOf } from "../../../support/display/navigation/facts/facts.moves";
import { pageFacts } from "../../../support/display/navigation/facts/facts.page";
import { HEADING_ONLY, settleRendered } from "../../../support/display/navigation/facts/facts.wait";
import { judgeFindings } from "../../../support/display/navigation/baseline";
import { readNavigationBaseline, readSheetLayers } from "../../../support/display/navigation/files";
import { judgeNavigation, judgeUnknown, sheetOf } from "../../../support/display/navigation/judge";
import { sheetEndOf } from "../../../support/display/navigation/judge.sheet";
import { saveNavigationResults } from "../../../support/display/navigation/report";
import { UNKNOWN_ADDRESSES } from "../../../support/display/navigation/unknown";

// US-QS-32, issue 2748 (FX-41): every screen of the register is opened at 390x844 and judged for its navigation (judge.ts): the bar
// selects the tab of the screen (SG-NAV-01, F-0219), the chevron, Back of the browser, Back after a reload and Escape land on the
// parent (SG-NAV-05, SG-HEAD-04), at most one dialog is open and it has its way out and its end (SG-SHEET-01 to SG-SHEET-04), and an
// address that names nothing keeps its address and says why (SG-STATE-01, SG-STATE-04, F-0103, F-0168). The findings are compared
// with app/config/gates/baselines/navigation-baseline.json: a new one fails, and so does a listed one that is gone. Registered from
// one-screen.spec.ts, so the screens of a pull request (UI_SCREENS), a shard and the full run cover it, each screen once. The
// 200 % text run (ONE_SCREEN_SIZES=text200) measures sizes only and skips it.

const VIEWPORT = { width: 390, height: 844 } as const;

/** A signed-in context that reads and never writes, with the failing path of the screen (as the one-screen measure has it). */
async function contextOf(
  browser: Browser,
  state: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined,
  screen: Screen | null,
  api: string,
): Promise<BrowserContext> {
  const context = await browser.newContext({
    locale: "de-DE",
    colorScheme: "light",
    viewport: VIEWPORT,
    // The installed app's worker fetches every file of the build into its cache on the first page; the pages of the moves,
    // opened in the same context, then load beside that and are judged while they still load (US-QS-30).
    serviceWorkers: "block",
    ...(state ? { storageState: state } : {}),
  });
  await context.route(`${api}/**`, (route) =>
    route.request().method() === "GET" ? route.continue() : route.abort(),
  );
  if (screen) {
    await applyScreenWrites(context, screen, api);
  }
  return context;
}

export function navigationTests(screens: readonly Screen[], api: string, write: boolean): void {
  const layers = readSheetLayers();
  test.describe("US-QS-32 navigation: tab, back and sheets (SG-NAV-04, SG-NAV-05)", () => {
    for (const screen of screens) {
      const nav = navigationOf(screen);
      test(`US-QS-32 navigation: ${screen.id}`, async ({ browser, states }) => {
        test.skip(activeSizeSet() === "text200", "the 200 % text run measures sizes only");
        // The register check (registerProblems) names every screen without tab and parent; none is skipped silently (P-10).
        if (nav === null) throw new Error(`${screen.id}: no tab and parent in the register`);
        const context = await contextOf(browser, await states(screen.account), screen, api);
        const page = await context.newPage();
        page.on("dialog", (dialog) => void dialog.dismiss().catch(() => undefined));
        try {
          await openScreen(page, WEB, screen);
          // A sheet of the address opens when its data is read: on a slow runner that is after the settle (issue 1889).
          await settleSheet(page);
          await settleRendered(page, { bar: nav.tab !== null, chevron: nav.parent !== null });
          const first = await pageFacts(page);
          const moves = await movesOf(page, context, { base: WEB, screen, parent: nav.parent });
          const sheet = sheetOf(first.address);
          const end = sheet === null ? null : sheetEndOf(layers, sheet, screen.layerFile);
          const found = judgeNavigation({ id: screen.id, ...nav, end }, { page: first, moves });
          saveNavigationResults({ screen: screen.id, findings: found });
          if (!write)
            expect(
              judgeFindings(screen.id, found, readNavigationBaseline(), Boolean(screen.unstable)),
              screen.id,
            ).toEqual([]);
        } finally {
          await context.close();
        }
      });
    }
    const here = new Set(screens.map((s) => s.id));
    for (const probe of UNKNOWN_ADDRESSES.filter((p) => here.has(p.home))) {
      test(`US-QS-32 navigation: ${probe.id} names nothing and says so`, async ({
        browser,
        states,
      }) => {
        test.skip(activeSizeSet() === "text200", "the 200 % text run measures sizes only");
        const context = await contextOf(browser, await states(probe.account), null, api);
        const page = await context.newPage();
        try {
          await page.goto(WEB + probe.path);
          await settle(page);
          // The frame holds its notice for 1.5 s while a layer may still register (SG-STATE-02, layer-host.tsx), and a sheet
          // that opens is a dialog: wait for either, a silent address shows neither and is judged as it is.
          await settleSheet(page, probe.path);
          await settleRendered(page, HEADING_ONLY);
          const found = judgeUnknown(probe.path, await pageFacts(page));
          saveNavigationResults({ screen: probe.id, findings: found });
          if (!write)
            expect(judgeFindings(probe.id, found, readNavigationBaseline()), probe.id).toEqual([]);
        } finally {
          await context.close();
        }
      });
    }
  });
}
