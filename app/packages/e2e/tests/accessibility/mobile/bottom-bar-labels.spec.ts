import { signInToApp } from "../../../support/display/display";
import { expect, test } from "../../../support/fixtures";
import { deferredOn } from "../../../support/deferred";
import {
  TABS,
  VISIBLE,
  expectNoCutOnEveryTab,
  expectWidths,
  expectWholeLabel,
  setText,
} from "./bottom-bar-labels.checks";

// US-QS-32 (issue 2245, SG-NAV-01, SG-NAV-07): the tab bar has five fixed tabs at every text size and no "Mehr". Its labels keep every
// word whole: a label wraps at spaces to at most two lines, and a word too wide for its slot shrinks, never below 12 px.
// Without the service worker of the finished build: a request it answers never reaches the `page.route` of the last test (issue 3160).
// The 200 % text halves are deferred (owner decision 2026-12-25, US-QG-02): they run with E2E_DEFERRED=text-200; the 100 % halves stay.
test.use({ serviceWorkers: "block" });

for (const percent of [100, 200] as const) {
  test(`US-QS-32 the bottom bar labels keep every word whole and inside their slot at 360 to 430 px, ${percent} % text (issue 2245)`, async ({
    page,
    account,
  }, info) => {
    test.skip(
      percent === 200 && !deferredOn("text-200"),
      "200 % text is deferred: run it with E2E_DEFERRED=text-200",
    );
    test.skip(info.project.name !== "mobil", "the bottom bar shows below md, a phone width");
    test.setTimeout(120_000);
    await signInToApp(page, account);
    const labels = page.locator(VISIBLE);
    await expect(labels.first()).toBeVisible();
    // The bar holds the longest labels, "Entdecken" and "Sammlung", so the words checked here are the widest ones.
    expect(await labels.allTextContents()).toEqual(TABS);
    if (percent === 200) await setText(page, 200);
    await expectWidths(page, labels, percent);
  });
}

test("US-QS-32 at 200 % text the bar still has the five tabs, Entdecken among them, and no Mehr: one line or two, never a moved tab (SG-NAV-01, SG-NAV-07)", async ({
  page,
  account,
}, info) => {
  test.skip(!deferredOn("text-200"), "200 % text is deferred: run it with E2E_DEFERRED=text-200");
  test.skip(info.project.name !== "mobil", "the bottom bar shows below md, a phone width");
  test.setTimeout(120_000);
  await signInToApp(page, account);
  await setText(page, 200);
  const bar = page.getByRole("navigation", { name: "Navigation unten" });
  for (const width of [360, 430]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(bar.getByRole("link", { name: "Entdecken" })).toBeVisible();
    await expect(bar.getByRole("button")).toHaveCount(0);
    await expect(bar.getByRole("link")).toHaveCount(5);
    const labels = page.locator(VISIBLE);
    expect(await labels.allTextContents(), `${width} px`).toEqual(TABS);
    for (let i = 0; i < 5; i++)
      await expectWholeLabel(labels.nth(i), `slot ${i} at ${width} px`, 2);
  }
});

test("US-QS-32 no label of the five shows an ellipsis, whichever tab is selected: 360 px and 320 px at 100 % text (SG-NAV-07, issue 2778)", async ({
  page,
  account,
}, info) => {
  test.skip(info.project.name !== "mobil", "the bottom bar shows below md, a phone width");
  test.setTimeout(180_000);
  await signInToApp(page, account);
  await page.evaluate(() => document.fonts.ready);
  // The widest labels are "Sammlung" and "Entdecken", selected (semibold) and not. At 320 px and the text size of the device the
  // 12 px floor and the slot still fit "Entdecken".
  await page.setViewportSize({ width: 360, height: 800 });
  await expectNoCutOnEveryTab(page, "360 px, 100 % text");
  await page.setViewportSize({ width: 320, height: 800 });
  await expectNoCutOnEveryTab(page, "320 px, 100 % text");
});

test("US-QS-32 no label of the five shows an ellipsis, whichever tab is selected: 360 px at 200 % text (SG-NAV-07, issue 2778)", async ({
  page,
  account,
}, info) => {
  test.skip(!deferredOn("text-200"), "200 % text is deferred: run it with E2E_DEFERRED=text-200");
  test.skip(info.project.name !== "mobil", "the bottom bar shows below md, a phone width");
  test.setTimeout(180_000);
  await signInToApp(page, account);
  await page.evaluate(() => document.fonts.ready);
  // A window below 360 px at 200 % text may clip a label (owner, 2026-12-04), so the check stays at 360 px.
  await page.setViewportSize({ width: 360, height: 800 });
  await setText(page, 200);
  await expectNoCutOnEveryTab(page, "360 px, 200 % text");
});

for (const percent of [100, 200] as const) {
  test(`US-QS-32 the five labels of the bar share one font size at 360, 393 and 430 px, ${percent} % text (SG-NAV-07, issue 2806)`, async ({
    page,
    account,
  }, info) => {
    test.skip(
      percent === 200 && !deferredOn("text-200"),
      "200 % text is deferred: run it with E2E_DEFERRED=text-200",
    );
    test.skip(info.project.name !== "mobil", "the bottom bar shows below md, a phone width");
    test.setTimeout(120_000);
    await signInToApp(page, account);
    await page.evaluate(() => document.fonts.ready);
    const sizes = () =>
      page
        .locator(VISIBLE)
        .evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
    if (percent === 200) await setText(page, 200);
    for (const width of [360, 393, 430]) {
      await page.setViewportSize({ width, height: 800 });
      const fonts = await sizes();
      const where = `${width} px, ${percent} % text: ${fonts.join(", ")}`;
      expect(fonts, where).toHaveLength(TABS.length);
      // A layout unit is 1/64 px: equal slots may differ by that much, not by the 8 px the word-by-word sizes gave.
      expect(Math.max(...fonts) - Math.min(...fonts), where).toBeLessThan(0.1);
    }
  });
}

for (const percent of [100, 200] as const) {
  test(`US-QS-32 the start bar has the height of the shell's bar at ${percent} % text (issue 2230, SG-NAV-01)`, async ({
    page,
    account,
  }, info) => {
    test.skip(
      percent === 200 && !deferredOn("text-200"),
      "200 % text is deferred: run it with E2E_DEFERRED=text-200",
    );
    test.skip(info.project.name !== "mobil", "the bottom bar shows below md, a phone width");
    test.setTimeout(120_000);
    await signInToApp(page, account);
    await page.setViewportSize({ width: 360, height: 800 });
    // The shell's module (in the finished build: the file of the signed-in frame) waits for `hold` while the start frame stands (SG-STATE-02).
    let hold: Promise<void> = Promise.resolve();
    await page.route(/app-shell|signed-in-frame-/, async (route) => {
      await hold;
      await route.continue();
    });
    let release = (): void => undefined;
    hold = new Promise<void>((resolve) => (release = resolve));
    await page.goto("/collection");
    await setText(page, percent);
    const start = page.locator("[data-start-bar]");
    await expect(start).toBeAttached();
    const startHeight = await start.evaluate((el) => el.getBoundingClientRect().height);
    release();
    const real = page.locator("nav[data-bottom-bar]");
    await expect(real).toBeVisible();
    const realHeight = await real.evaluate((el) => el.getBoundingClientRect().height);
    expect(
      Math.abs(startHeight - realHeight),
      `${percent} % text: start ${startHeight}, bar ${realHeight}`,
    ).toBeLessThan(0.5);
  });
}
