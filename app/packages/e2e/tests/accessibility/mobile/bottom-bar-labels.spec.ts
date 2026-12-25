import type { Locator, Page } from "@playwright/test";
import { brokenWords, signInToApp } from "../../../support/display/display";
import { expect, test } from "../../../support/fixtures";

// US-QS-32 (issue 2245, SG-NAV-01, SG-NAV-07): the tab bar has five fixed tabs at every text size and no "Mehr". Its labels keep every
// word whole: a label wraps at spaces to at most two lines, and a word too wide for its slot shrinks, never below 12 px.
// Without the service worker of the finished build: a request it answers never reaches the `page.route` of the last test (issue 3160).
test.use({ serviceWorkers: "block" });

/** The five tabs of the bar, in their order (SG-NAV-01). */
const TABS = ["Heute", "Sammlung", "Entdecken", "Freunde", "Konto"];

/** The visible words of the bar's slots; a locked destination's screen-reader span is not among them. */
const VISIBLE = "nav[data-bottom-bar] span.block:visible";

/**
 * The font size, the lines and the fit of a visible label in its slot (SG-NAV-07). `cut` is how far the natural width of the text
 * (a Range over its contents, in fractions of a pixel) is beyond the box that shows it: above 0 the browser draws the ellipsis.
 * `scrollWidth` alone does not tell: it is a whole number, and a text 0.4 px too wide has the same one as its box.
 */
async function metricsOf(label: Locator) {
  return label.evaluate((el) => {
    const slot = el.closest("nav[data-bottom-bar] > *") ?? el;
    const word = el.getBoundingClientRect();
    const box = slot.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    return {
      font: parseFloat(getComputedStyle(el).fontSize),
      lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size,
      overflow: el.scrollWidth - el.clientWidth,
      outside: word.left < box.left - 1 || word.right > box.right + 1,
      cut: range.getBoundingClientRect().width - word.width,
    };
  });
}

/** One visible label: whole words, inside its slot, at most `maxLines` lines and never below 12 px (SG-NAV-07). */
async function expectWholeLabel(label: Locator, where: string, maxLines: number): Promise<void> {
  expect(await brokenWords(label), where).toEqual([]);
  const m = await metricsOf(label);
  expect(m.overflow, `${where}: sideways overflow`).toBeLessThanOrEqual(1);
  expect(m.outside, `${where}: box outside its slot`).toBe(false);
  expect(m.lines, `${where}: lines`).toBeLessThanOrEqual(maxLines);
  expect(m.font, `${where}: font size (12 px floor)`).toBeGreaterThanOrEqual(11.99);
  // The ellipsis is the last resort: none of the five labels shows it where the width allows (a layout unit is 1/64 px).
  expect(m.cut, `${where}: text wider than its box, so an ellipsis is drawn`).toBeLessThanOrEqual(
    0.02,
  );
}

/** Every visible label of the bar at each phone width, at one text size (SG-NAV-07, issue 2245). */
async function expectWidths(page: Page, labels: Locator, percent: number): Promise<void> {
  for (const width of [360, 393, 412, 430]) {
    await page.setViewportSize({ width, height: 800 });
    const count = await labels.count();
    for (let i = 0; i < count; i++) {
      const label = labels.nth(i);
      await expectWholeLabel(
        label,
        `${(await label.textContent()) ?? "?"} at ${width} px and ${percent} % text`,
        2,
      );
    }
  }
}

/** The root font size doubles, as the browser's text setting does: the bar measures its text size in rem. */
async function setText(page: Page, percent: number): Promise<void> {
  await page.addStyleTag({ content: `html { font-size: ${percent}% !important; }` });
}

test("US-QS-32 the bottom bar labels keep every word whole and inside their slot at 360 to 430 px, 100 % and 200 % text (issue 2245)", async ({
  page,
  account,
}, info) => {
  test.skip(info.project.name !== "mobil", "the bottom bar shows below md, a phone width");
  test.setTimeout(120_000);
  await signInToApp(page, account);
  const labels = page.locator(VISIBLE);
  await expect(labels.first()).toBeVisible();
  // The bar holds the longest labels, "Entdecken" and "Sammlung", so the words checked here are the widest ones.
  expect(await labels.allTextContents()).toEqual(TABS);
  await expectWidths(page, labels, 100);
  await setText(page, 200);
  await expectWidths(page, labels, 200);
});

test("US-QS-32 at 200 % text the bar still has the five tabs, Entdecken among them, and no Mehr: one line or two, never a moved tab (SG-NAV-01, SG-NAV-07)", async ({
  page,
  account,
}, info) => {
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

/** Selects each tab in turn, so its label has the semibold look, and checks the five labels of the bar for a cut (SG-NAV-07). */
async function expectNoCutOnEveryTab(page: Page, where: string): Promise<void> {
  const bar = page.getByRole("navigation", { name: "Navigation unten" });
  for (const tab of TABS) {
    const link = bar.getByRole("link", { name: tab });
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
    await page.evaluate(() => document.fonts.ready);
    const labels = page.locator(VISIBLE);
    expect(await labels.allTextContents()).toEqual(TABS);
    for (let i = 0; i < TABS.length; i++)
      await expectWholeLabel(labels.nth(i), `${TABS[i] ?? "?"} with ${tab} selected, ${where}`, 2);
  }
}

test("US-QS-32 no label of the five shows an ellipsis, whichever tab is selected: 360 px at 100 % and 200 % text, 320 px at 100 % text (SG-NAV-07, issue 2778)", async ({
  page,
  account,
}, info) => {
  test.skip(info.project.name !== "mobil", "the bottom bar shows below md, a phone width");
  test.setTimeout(180_000);
  await signInToApp(page, account);
  await page.evaluate(() => document.fonts.ready);
  // The widest labels are "Sammlung" and "Entdecken", selected (semibold) and not. A window below 360 px at 200 % text may clip a
  // label (owner, 2026-12-04); at 320 px and the text size of the device the 12 px floor and the slot still fit "Entdecken".
  await page.setViewportSize({ width: 360, height: 800 });
  await expectNoCutOnEveryTab(page, "360 px, 100 % text");
  await page.setViewportSize({ width: 320, height: 800 });
  await expectNoCutOnEveryTab(page, "320 px, 100 % text");
  await setText(page, 200);
  await page.setViewportSize({ width: 360, height: 800 });
  await expectNoCutOnEveryTab(page, "360 px, 200 % text");
});

test("US-QS-32 the five labels of the bar share one font size at 360, 393 and 430 px, 100 % and 200 % text (SG-NAV-07, issue 2806)", async ({
  page,
  account,
}, info) => {
  test.skip(info.project.name !== "mobil", "the bottom bar shows below md, a phone width");
  test.setTimeout(120_000);
  await signInToApp(page, account);
  await page.evaluate(() => document.fonts.ready);
  const sizes = () =>
    page
      .locator(VISIBLE)
      .evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
  for (const percent of [100, 200]) {
    if (percent === 200) await setText(page, 200);
    for (const width of [360, 393, 430]) {
      await page.setViewportSize({ width, height: 800 });
      const fonts = await sizes();
      const where = `${width} px, ${percent} % text: ${fonts.join(", ")}`;
      expect(fonts, where).toHaveLength(TABS.length);
      // A layout unit is 1/64 px: equal slots may differ by that much, not by the 8 px the word-by-word sizes gave.
      expect(Math.max(...fonts) - Math.min(...fonts), where).toBeLessThan(0.1);
    }
  }
});

test("US-QS-32 the start bar has the height of the shell's bar at 100 % and 200 % text (issue 2230, SG-NAV-01)", async ({
  page,
  account,
}, info) => {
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
  for (const percent of [100, 200]) {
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
  }
});
