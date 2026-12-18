import { settle } from "../../display/one-screen/fit";
import { layerOf } from "../../fixtures";
import { boolCheck } from "../check";
import { shownWithin } from "../check.page";
import type { FlowContext } from "../flow";

// Steps of the plant flows (issue 2878): a control action that may be missing, and the marker ("Kennzeichen") of a plant on its own
// page. plant-create-step-two uses both: the marker of a plant the account does not own yet is set on the plant page after the save.

const SHORT_MS = 10_000;
const LONG_MS = 20_000;

/** Runs one control action: a control that is missing or not ready in time gives false, and its check names it (no hang). */
export function tried(action: () => Promise<unknown>): Promise<boolean> {
  return action().then(
    () => true,
    () => false,
  );
}

/** The marker of the new plant on its page: "Mehr", "Kennzeichen ändern", the field, "Kennzeichen sichern". */
export async function markOnPlantPage(ctx: FlowContext, marker: string): Promise<void> {
  const { page } = ctx;
  const menu = await tried(() =>
    page.getByRole("button", { name: "Mehr", exact: true }).click({ timeout: SHORT_MS }),
  );
  ctx.check(boolCheck("mark: the menu Mehr opens", menu, menu ? "opened" : "missing"));
  if (!menu) return;
  const change = await tried(() =>
    page
      .getByRole("menuitem", { name: "Kennzeichen ändern", exact: true })
      .click({ timeout: SHORT_MS }),
  );
  ctx.check(
    boolCheck("mark: the menu offers Kennzeichen ändern", change, change ? "chosen" : "missing"),
  );
  if (!change) return;
  const sheet = layerOf(page, "Kennzeichen ändern");
  const typed = await tried(() =>
    sheet.getByRole("textbox", { name: /^Kennzeichen/ }).fill(marker, { timeout: SHORT_MS }),
  );
  ctx.check(
    boolCheck("mark: the marker field takes the marker", typed, typed ? "filled" : "missing"),
  );
  if (!typed) return;
  const sent = await tried(() =>
    sheet
      .getByRole("button", { name: "Kennzeichen sichern", exact: true })
      .click({ timeout: SHORT_MS }),
  );
  ctx.check(
    boolCheck(
      "mark: the action Kennzeichen sichern is pressed",
      sent,
      sent ? "pressed" : "missing",
    ),
  );
}

/** The plant page carries the marker in its heading (the name with its marker), read after the save or the marker change. */
export async function markerShownCheck(ctx: FlowContext, marker: string): Promise<void> {
  const heading = ctx.page.getByRole("heading", { name: marker }).first();
  const shown = await shownWithin(heading, LONG_MS);
  ctx.check(
    boolCheck(`the plant page shows the marker "${marker}"`, shown, shown ? "shown" : "missing"),
  );
  await settle(ctx.page);
  await ctx.shot("marked");
}
