import type { Page } from "@playwright/test";
import { settle } from "./display/one-screen/fit.settle";

/**
 * One sideways move of a finger across the content of the shown tab, between the edges that belong to the system
 * (US-QS-34, SG-TOUCH-06). The bar of a phone is outside the area of the gesture.
 */
export async function swipe(page: Page, fromX: number, toX: number): Promise<void> {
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
