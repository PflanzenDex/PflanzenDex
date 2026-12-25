import type { Page } from "@playwright/test";
import {
  VIEWS,
  controlsWithoutBoundary,
  focusIndicator,
  openView,
  signInToApp,
  unreadableStatusTexts,
} from "../../../support/display/display";
import { expect, test } from "../../../support/fixtures";
import { deferredOn } from "../../../support/deferred";

// US-QS-12: the system settings "reduce motion", forced colors (Windows contrast themes) and the dark scheme.

/** Running animations and transitions longer than a blink (10 ms). */
async function longAnimations(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    document
      .getAnimations()
      .map((a) => ({ a, ms: Number(a.effect?.getComputedTiming().duration ?? 0) }))
      .filter(({ ms }) => ms > 10)
      .map(({ a, ms }) => `${a.constructor.name} ${ms} ms`),
  );
}

/** Tabs through the first stops of the view and returns those without a visible focus indicator. */
async function stopsWithoutFocusIndicator(page: Page, needRing: boolean): Promise<string[]> {
  const missing: string[] = [];
  for (let stop = 0; stop < 12; stop += 1) {
    await page.keyboard.press("Tab");
    const focus = await focusIndicator(page);
    if (!focus) break;
    const ring = needRing && focus.ring !== "none";
    if (focus.outline === "none" && !ring) missing.push(focus.element);
  }
  return missing;
}

test.describe("US-QS-12 adaptable display: reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("US-QS-12 with reduced motion the tab bar and the controls do not animate (2.3.3, DS-19)", async ({
    page,
    account,
  }, info) => {
    test.skip(info.project.name !== "mobil", "the tab bar exists below md");
    await signInToApp(page, account);
    await openView(page, "/");
    // The bar holds the five tabs of every account and no overflow tab (SG-NAV-01, DS-25).
    expect(await longAnimations(page)).toEqual([]);
    const link = page
      .getByRole("navigation", { name: "Navigation unten" })
      .getByRole("link")
      .first();
    expect(await link.evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(
      /^0s$|^0\.0+\d*s$|^1e-0\ds$/,
    );
  });
});

// The two colour settings open every view in a test of its own (issue 3160): the register grows with the app, and one test
// for all views ran out of its minute. A failure names its view in the test title.
test.describe("US-QS-12 adaptable display: forced colors", () => {
  test.skip(
    !deferredOn("forced-colors"),
    "forced colors is deferred: run it with E2E_DEFERRED=forced-colors",
  );
  test.use({ forcedColors: "active" });
  test.skip(({ isMobile }) => isMobile, "Windows contrast themes are a desktop setting");

  for (const view of VIEWS) {
    test(`US-QS-12 in forced colors focus indicator, control borders and status texts stay visible on ${view} (1.4.11, 2.4.7)`, async ({
      page,
      account,
    }) => {
      await signInToApp(page, account);
      await openView(page, view);
      // Box shadows (the focus ring) are dropped in forced colors, so the outline must carry the focus.
      expect(await stopsWithoutFocusIndicator(page, false)).toEqual([]);
      expect(await controlsWithoutBoundary(page)).toEqual([]);
      expect(await unreadableStatusTexts(page)).toEqual([]);
    });
  }
});

test.describe("US-QS-12 adaptable display: dark scheme", () => {
  test.use({ colorScheme: "dark" });

  for (const view of VIEWS) {
    test(`US-QS-12 in the dark scheme focus indicator and status texts stay visible on ${view} (1.4.11, 2.4.7)`, async ({
      page,
      account,
    }) => {
      // The contrast of ring, field boundary and texts in dark is computed by style-contrast.test.ts (DS-20).
      await signInToApp(page, account);
      await openView(page, view);
      expect(await stopsWithoutFocusIndicator(page, true)).toEqual([]);
      expect(await unreadableStatusTexts(page)).toEqual([]);
    });
  }
});
