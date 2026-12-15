import { expect, type Locator, type Page } from "@playwright/test";

// US-QS-08, US-QS-32: the keyboard helper of an open menu (SG-HEAD-05). Nothing here clicks.

/**
 * Inside an open menu: presses ArrowDown until `target` has the focus, then `key` (Enter by default). A menu keeps its items
 * out of the Tab order and closes on Tab (WAI-ARIA menu pattern), so `press` of `keyboard.ts` cannot reach an item.
 */
export async function chooseMenuItem(
  page: Page,
  target: Locator,
  options: { key?: string; max?: number } = {},
): Promise<void> {
  await expect(target).toBeVisible();
  for (let i = 0; i < (options.max ?? 12); i++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("ArrowDown");
  }
  await expect(target).toBeFocused();
  await page.keyboard.press(options.key ?? "Enter");
}
