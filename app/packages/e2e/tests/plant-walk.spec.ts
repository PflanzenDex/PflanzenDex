import type { Page } from "@playwright/test";
import { axeReport } from "../support/axe";
import {
  chooseSpecies,
  createLocation,
  expect,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../support/fixtures";
import { settle } from "../support/display/one-screen/fit.settle";
import { createPlant } from "../support/new-plant";
import { addressOf, expectAddress } from "../support/species-page";

// US-QS-34 (SG-TOUCH-06, SG-NAV-05): the walk from a plant to its neighbour in the list that opened it. Real browser, real
// API: the history entries and `history.state` are the browser's own, and on the phone project the swipe is a real touch.

const plantRows = (page: Page) => page.getByRole("grid", { name: "Pflanzen" }).getByRole("link");
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const next = (page: Page) => page.getByRole("button", { name: "Nächste Pflanze" });
const previous = (page: Page) => page.getByRole("button", { name: "Vorherige Pflanze" });

/**
 * One sideways move of a finger across the content of the shown tab, between the edges that belong to the system. The
 * bar of a phone is outside the area of the gesture.
 */
async function swipe(page: Page, fromX: number, toX: number): Promise<void> {
  // A page that still slides in takes no touch.
  await settle(page);
  const box = await page.getByRole("tabpanel").boundingBox();
  const y = box ? box.y + 24 : 300;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x === undefined ? [] : [{ x, y }],
    });
  await touch("touchStart", fromX);
  for (let step = 1; step <= 8; step += 1)
    await touch("touchMove", fromX + ((toX - fromX) * step) / 8);
  await touch("touchEnd");
  await cdp.detach();
}

test("US-QS-34 a plant opened from the list walks to its neighbour, and one Back returns to the list at its row", async ({
  page,
  account,
  isMobile,
}, info) => {
  test.setTimeout(180_000);
  const latin = uniqueLatin("Walkia");
  await signIn(page, account);
  await createLocation(page, "Fensterbank");
  await proposeSpecies(page, latin);
  await createPlant(page, { location: "Fensterbank", marker: "Nord" });
  await chooseSpecies(page, latin);
  await createPlant(page, { location: "Fensterbank", marker: "Süd" });

  const rows = plantRows(page);
  await expect(rows).toHaveCount(2);
  const list = addressOf(page);
  await rows.first().click();
  await expect(previous(page)).toHaveAttribute("aria-disabled", "true");
  const first = (await title(page).textContent()) ?? "";
  await axeReport(page, info, "plant-page-walk", { blocking: true });

  // The step replaces the entry, keeps the focus on its control and shows the end of the order.
  await next(page).click();
  await expect(title(page)).not.toHaveText(first);
  await expect(next(page)).toHaveAttribute("aria-disabled", "true");
  await expect(next(page)).toBeFocused();

  // A reload keeps the order of the list; one Back returns to it and gives the row of the last shown plant the focus.
  await page.reload();
  await expect(previous(page)).toBeVisible();
  await page.goBack();
  await expectAddress(page, list);
  await expect(rows.nth(1)).toBeFocused();

  // A finger takes the same step as the control (the phone project only: a mouse never swipes).
  if (isMobile) {
    await rows.first().click();
    await expect(title(page)).toHaveText(first);
    await swipe(page, 250, 40);
    await expect(title(page)).not.toHaveText(first);
    await swipe(page, 40, 250);
    await expect(title(page)).toHaveText(first);
    await page.goBack();
    await expectAddress(page, list);
  }

  // A direct link has no list: no control, and nothing to walk.
  await rows.first().click();
  await expect(next(page)).toBeVisible();
  const address = addressOf(page);
  const direct = await page.context().newPage();
  await direct.goto(address);
  await expect(title(direct)).toHaveText(first);
  await expect(next(direct)).toHaveCount(0);
  await expect(previous(direct)).toHaveCount(0);
});
