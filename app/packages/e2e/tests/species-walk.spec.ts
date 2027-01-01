import type { Page, TestInfo } from "@playwright/test";
import { axeReport } from "../support/axe";
import { expect, proposeSpecies, signIn, test, uniqueLatin } from "../support/fixtures";
import { cancelNewPlant } from "../support/new-plant";
import { addressOf, expectAddress, isSplit } from "../support/species-page";
import { swipe } from "../support/swipe";
import { openTabStart } from "../support/tabs";

// US-QS-34 (SG-TOUCH-06, SG-NAV-05): the walk from a species to its neighbour in the search hits and from a wish to its
// neighbour in the wishlist. Real browser, real API; from 1024 px (the project "desktop") the page stands in its pane.

/** The rows of a list that passes its order: a Back from the walk gives one of them the focus. */
const rows = (page: Page) => page.locator("[id^='walk-row-']");
const wishButton = (page: Page) => page.getByRole("button", { name: "Wunsch erfassen" });
const inactive = ["aria-disabled", "true"] as const;

/** The name of the shown species: the pane's h2 beside the list, the page's h1 on a phone. */
const title = (page: Page, genus: string) =>
  isSplit(page)
    ? page.locator("[data-page-pane]").getByRole("heading", { level: 2, name: genus })
    : page.getByRole("heading", { level: 1, name: genus });

/** Two species of a genus of its own, so the search of the catalog shows exactly these. */
async function searchOfTwo(page: Page): Promise<{ genus: string; list: string }> {
  const genus = `Walk${uniqueLatin("Walk").split(" ")[1]}`;
  for (const epithet of ["alpha", "beta"]) {
    await proposeSpecies(page, `${genus} ${epithet}`);
    await cancelNewPlant(page);
  }
  await openTabStart(page, "Entdecken");
  await page.getByRole("button", { name: "Katalog" }).click();
  await page.getByLabel("Lateinischer oder deutscher Name").fill(genus);
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe(genus);
  await expect(rows(page)).toHaveCount(2);
  return { genus, list: addressOf(page) };
}

/** Both species from the search hits: one step each way, and a wish for each, which the wishlist walk needs. */
async function walkHits(page: Page, info: TestInfo, genus: string): Promise<string> {
  const next = page.getByRole("button", { name: "Nächste Art" });
  const previous = page.getByRole("button", { name: "Vorherige Art" });
  await rows(page).first().click();
  await expect(previous).toHaveAttribute(...inactive);
  const first = (await title(page, genus).textContent()) ?? "";
  await axeReport(page, info, "species-page-walk", { blocking: true });

  // The step replaces the entry, keeps the chosen tab and the focus on its control, and shows the end of the order.
  const origin = page.getByRole("tab", { name: "Herkunft" });
  await origin.click();
  await next.click();
  await expect(title(page, genus)).not.toHaveText(first);
  await expect(origin).toHaveAttribute("aria-selected", "true");
  await expect(next).toHaveAttribute(...inactive);
  await expect(next).toBeFocused();
  await wishButton(page).click();
  await expect(wishButton(page)).toHaveCount(0);
  await previous.click();
  await expect(title(page, genus)).toHaveText(first);
  await wishButton(page).click();
  await expect(wishButton(page)).toHaveCount(0);
  await next.click();
  // The neighbour shows before the Back: the list gives the row of the last shown species the focus.
  await expect(title(page, genus)).not.toHaveText(first);
  return first;
}

/** The two wishes of the wishlist: a step, then one Back to the list at the row of the last one. */
async function walkWishes(page: Page): Promise<void> {
  await page.goto("/collection?view=wishlist");
  await expect(rows(page)).toHaveCount(2);
  const wishes = addressOf(page);
  await rows(page).first().click();
  const nextWish = page.getByRole("button", { name: "Nächster Wunsch" });
  await expect(page.getByRole("button", { name: "Vorheriger Wunsch" })).toHaveAttribute(
    ...inactive,
  );
  await nextWish.click();
  await expect(nextWish).toHaveAttribute(...inactive);
  await expect(nextWish).toBeFocused();
  await page.goBack();
  await expectAddress(page, wishes);
  await expect(rows(page).nth(1)).toBeFocused();
}

test("US-QS-34 a species and a wish walk to their neighbour, and one Back returns to the list at its row", async ({
  page,
  account,
  isMobile,
}, info) => {
  test.setTimeout(240_000);
  await signIn(page, account);
  const { genus, list } = await searchOfTwo(page);
  const first = await walkHits(page, info, genus);
  await page.goBack();
  await expectAddress(page, list);
  await expect(rows(page).nth(1)).toBeFocused();

  // A finger takes the same step as the control (the phone project only: a mouse never swipes).
  if (isMobile) {
    await rows(page).first().click();
    await expect(title(page, genus)).toHaveText(first);
    await swipe(page, 250, 40);
    await expect(title(page, genus)).not.toHaveText(first);
    await swipe(page, 40, 250);
    await expect(title(page, genus)).toHaveText(first);
    await page.goBack();
    await expectAddress(page, list);
  }

  await walkWishes(page);
});
