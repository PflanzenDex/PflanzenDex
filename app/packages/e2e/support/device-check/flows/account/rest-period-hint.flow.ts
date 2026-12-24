import type { Locator } from "@playwright/test";
import { boolCheck } from "../../check";
import { shownWithin, windowOf } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";

// PR #2848 (issue 2055, US-QS-32): the layer "Wann erinnern?" of the reminders names the quiet hours "Ruhezeit" and says in its
// hint "Beide Zeiten leer: keine Ruhezeit.", so a keeper with no quiet hours reads that none is set. The hint is a line of the
// layer, not of the plant care view: no care view of a plant shows it (the species has no rest period, the reminder does not
// depend on one). The flow reads the layer only and writes nothing: it opens "Wann erinnern?", reads the hint and its fields,
// and closes the layer with Escape.

const HINT = /Beide Zeiten leer: keine Ruhezeit\./;
const SHOW_MS = 10_000;

/** The group Ruhezeit and its two fields Von and Bis, read in the open layer. */
async function checkQuietFields(ctx: FlowContext, layer: Locator): Promise<void> {
  const legend = layer.getByText("Ruhezeit", { exact: true }).first();
  const legendShown = await shownWithin(legend, SHOW_MS);
  ctx.check(
    boolCheck("times: the group Ruhezeit is shown", legendShown, legendShown ? "shown" : "missing"),
  );
  // Both may stay empty, so their labels say "(optional)" (SG-FORM-01).
  const from = layer.getByLabel("Von (optional)", { exact: true });
  const to = layer.getByLabel("Bis (optional)", { exact: true });
  const fields = (await from.count()) > 0 && (await to.count()) > 0;
  ctx.check(
    boolCheck(
      "times: the quiet hours have their two fields Von and Bis",
      fields,
      fields ? "two fields" : "missing",
    ),
  );
}

/** The hint stays within the width of the cell: a line that runs past the edge is cut off for the keeper. */
async function checkHintWidth(ctx: FlowContext, hint: Locator): Promise<void> {
  const box = await hint.boundingBox();
  const win = await windowOf(ctx.page);
  const inside = box !== null && box.x >= 0 && box.x + box.width <= win.width + 0.5;
  ctx.check(
    boolCheck(
      "times: the hint lies within the width of the screen",
      inside,
      box ? `x ${Math.round(box.x)}, width ${Math.round(box.width)} of ${win.width}` : "no box",
    ),
  );
}

export default defineFlow({
  name: "rest-period-hint",
  title:
    "The quiet hours of the reminder times say 'keine Ruhezeit' when both times are empty (PR #2848, issue 2055)",
  screen: "account-reminders",
  async run(ctx) {
    const { page } = ctx;
    const opener = page.getByRole("button", { name: /^Wann erinnern\?/ }).first();
    const opened = await opener.isVisible().catch(() => false);
    ctx.check(
      boolCheck("times: the row Wann erinnern? is shown", opened, opened ? "shown" : "missing"),
    );
    if (!opened) return;
    await opener.click();
    const layer = page.getByRole("dialog", { name: "Wann erinnern?", exact: true });
    const inLayer = await shownWithin(layer, SHOW_MS);
    ctx.check(
      boolCheck("times: the layer Wann erinnern? opens", inLayer, inLayer ? "open" : "closed"),
    );
    if (!inLayer) return;

    await checkQuietFields(ctx, layer);

    const hint = layer.getByText(HINT).first();
    const hinted = await shownWithin(hint, SHOW_MS);
    ctx.check(
      boolCheck(
        "times: the hint says 'Beide Zeiten leer: keine Ruhezeit.'",
        hinted,
        hinted ? "shown" : "missing",
      ),
    );
    if (hinted) await checkHintWidth(ctx, hint);
    await ctx.shot("times");
    await page.keyboard.press("Escape");
    const closed = await layer.waitFor({ state: "detached", timeout: SHOW_MS }).then(
      () => true,
      () => false,
    );
    ctx.check(
      boolCheck(
        "times: Escape closes the layer, nothing is saved",
        closed,
        closed ? "closed" : "open",
      ),
    );
  },
});
