import type { Locator } from "@playwright/test";
import { boolCheck, overflowCheck, stillCheck, type Boxes } from "../../check";
import { addressOf, boxesOf } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { openFirstPlant, SHORT_MS } from "./steps";

// q-226 (issue 3041): the repot form keeps its bar with "Abbrechen" and "Sichern" at the top of the window, 44 px high or more, on
// a 360 px phone without a sideways overflow, and the bar stays in place when the form is scrolled. "Abbrechen" closes the form and
// takes form=repot off the address. The form opens from the entry "Umtopfen" of the tab "Pflege".

const BAR_TOP_PX = 100;
const TOUCH_PX = 44;
// Layout snaps to the device pixels: a 44 px button can measure just under 44 px (small-android dark, 44.00 at two decimals in
// run 2 of issue 3041), so the height is compared with half a pixel of snapping. A button of 43.5 px or less still fails.
const SNAP_PX = 0.5;
const WHEEL_PX = 300;

type Name = "cancel" | "save";
type Bars = Record<Name, Locator>;

/** The position of a bar button for the detail: how far from the top, and how high. */
function describe(box: Boxes[string] | undefined): string {
  return box
    ? `${box.y.toFixed(1)} px from the top, ${box.height.toFixed(2)} px high`
    : "not shown";
}

/** The bar sits at the top with its buttons 44 px high or more, and the page does not stick out sideways. */
async function checkTop(ctx: FlowContext, named: Bars): Promise<void> {
  const { page, check } = ctx;
  const top = await boxesOf(named);
  const placed = (name: Name) => {
    const b = top[name];
    return !!b && b.y < BAR_TOP_PX && b.height >= TOUCH_PX - SNAP_PX;
  };
  check(
    boolCheck(
      "bar: Abbrechen and Sichern sit at the top, 44 px high or more",
      placed("cancel") && placed("save"),
      `Abbrechen ${describe(top.cancel)}; Sichern ${describe(top.save)}`,
    ),
  );

  const widths = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  check(
    overflowCheck(
      widths.sw > widths.cw + 1
        ? [`the page sticks out sideways by ${widths.sw - widths.cw} px`]
        : [],
    ),
  );
}

/** The bar stays in place while the form scrolls; "Abbrechen" closes the form and takes form=repot off the address. */
async function checkScrollAndCancel(ctx: FlowContext, named: Bars): Promise<void> {
  const { page, check, shot } = ctx;
  const before = await boxesOf(named);
  const size = page.viewportSize();
  await page.mouse.move((size?.width ?? 360) / 2, (size?.height ?? 640) / 2);
  await page.mouse.wheel(0, WHEEL_PX);
  await page.waitForTimeout(400);
  check(stillCheck(before, await boxesOf(named)));
  await shot("repot-scrolled");

  await named.cancel.click({ timeout: SHORT_MS });
  const closed = await page
    .waitForFunction(() => !location.search.includes("form=repot"), undefined, {
      timeout: SHORT_MS,
    })
    .then(
      () => true,
      () => false,
    );
  check(
    boolCheck(
      'cancel: "Abbrechen" closes the form (no form=repot in the address)',
      closed,
      await addressOf(page),
    ),
  );
}

export default defineFlow({
  name: "repot-form-top-bar",
  title:
    'Umtopf-Formular: die Leiste mit "Abbrechen" und "Sichern" bleibt oben und ohne Überlauf (q-226, issue 3041)',
  screen: "collection-plant-repot",
  run: async (ctx) => {
    const { page, base, check } = ctx;
    await openFirstPlant(page, base, "Pflege");
    const entry = page
      .getByRole("link", { name: /umtopf/i })
      .or(page.getByRole("button", { name: /umtopf/i }))
      .first();
    await entry.click({ timeout: SHORT_MS });
    const opened = await page.waitForURL(/form=repot/, { timeout: SHORT_MS }).then(
      () => true,
      () => false,
    );
    check(
      boolCheck(
        "form: the repot form opens (form=repot in the address)",
        opened,
        await addressOf(page),
      ),
    );
    if (!opened) return;

    const bar = page.locator("button[data-form-bar]");
    const named: Bars = {
      cancel: bar.filter({ hasText: "Abbrechen" }),
      save: bar.filter({ hasText: "Sichern" }),
    };
    await checkTop(ctx, named);
    await checkScrollAndCancel(ctx, named);
  },
});
