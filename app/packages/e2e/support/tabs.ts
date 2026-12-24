import { expect, type Page } from "@playwright/test";

/**
 * The start page of a tab of the bar, whatever the tab held. A tab that is chosen again comes back with the page that was
 * open above it (US-QS-32, SG-NAV-02), so a second tap on the tab, now the open one, goes to its start (SG-NAV-03).
 */
export async function openTabStart(page: Page, name: string): Promise<void> {
  const tab = page.getByRole("link", { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-current", "page");
  await tab.click();
}
