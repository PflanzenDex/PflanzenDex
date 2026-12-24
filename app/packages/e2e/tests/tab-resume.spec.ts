import type { Page } from "@playwright/test";
import { expect, signIn, test } from "../support/fixtures";
import { expectAddress } from "../support/species-page";

// SG-NAV-02 (issue 3216): a tab keeps its state: coming back to it shows the same mode and scroll position. Real browser: the
// window is the one scroll view (SG-LIST-02). A new account has little data, so the test makes every page taller than the
// window by a style of its own: what counts is the place, not the content. The window stays at least 30 rem high: below
// that the bottom bar is in the flow and no tab can be tapped without scrolling.

const scrollTop = (page: Page): Promise<number> => page.evaluate(() => Math.round(window.scrollY));

/** Waits until the view has its data and keeps its height: a view that still grows moves the place by itself. */
async function settled(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  await expect
    .poll(async () => {
      const before = await height();
      await page.waitForTimeout(500);
      return (await height()) - before;
    })
    .toBe(0);
}

/** Scrolls the settled page down by hand and returns where it stands. */
async function scrollDown(page: Page, by: number): Promise<number> {
  await settled(page);
  await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), by);
  await page.waitForTimeout(500);
  const at = await scrollTop(page);
  expect(at).toBeGreaterThan(0);
  return at;
}

test.describe("US-QS-32 · SG-NAV-02 a tab that is chosen again shows what it was left with", () => {
  test("US-QS-32 · SG-NAV-02 Sammlung scrolled, Heute, Sammlung: mode and place are back, and the other way round; the open tab goes to its start and top", async ({
    page,
    account,
  }) => {
    test.setTimeout(120_000);
    await signIn(page, account);
    await page.setViewportSize({ width: 360, height: 640 });
    await page.addStyleTag({ content: "main { min-height: 150vh; }" });
    const tab = (name: string) => page.getByRole("link", { name, exact: true }).first().click();
    await settled(page);
    await tab("Sammlung");
    await expectAddress(page, "/collection");
    await page.getByRole("button", { name: "Arten" }).click();
    await expectAddress(page, "/collection?view=species");
    const sammlung = await scrollDown(page, 100);

    await tab("Heute");
    await expectAddress(page, "/today");
    const heute = await scrollDown(page, 40);

    await tab("Sammlung");
    await expectAddress(page, "/collection?view=species");
    await expect.poll(() => scrollTop(page)).toBe(sammlung);

    await tab("Heute");
    await expectAddress(page, "/today");
    await expect.poll(() => scrollTop(page)).toBe(heute);

    // The open tab does not resume: it goes to the start of the tab, and a second tap scrolls to the top (SG-NAV-03).
    await tab("Sammlung");
    await expectAddress(page, "/collection?view=species");
    await expect.poll(() => scrollTop(page)).toBe(sammlung); // the page has arrived, so the tab counts as open
    await tab("Sammlung");
    await expectAddress(page, "/collection?view=plants");
    await scrollDown(page, 100);
    await tab("Sammlung");
    await expect.poll(() => scrollTop(page)).toBe(0);
  });
});
