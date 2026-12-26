import type { Locator, Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { layerOf } from "../../../fixtures";
import { boolCheck, focusCheck, heightCheck } from "../../check";
import { inViewCheck, type View } from "../../check.placement";
import { boxesOf, focusOf, windowOf } from "../../check.page";
import type { FlowContext } from "../../flow";

// FX-36 (issue 3008): the on-screen keyboard of a phone takes the lower part of the window. The check focuses the first field of
// the sheet, as a tap does, and then shrinks the window (the layout viewport of Android Chrome does this while a field has the
// focus). It judges "Abbrechen" and "Sichern" and the field inside the window that is left. Then the window is restored (the
// keyboard closes) and the height of the sheet must be the one it had when the field had the focus and the keyboard was not yet
// up: the focus can change the content (a field that loses it may show its error), and that is no effect of the keyboard. iOS
// Safari moves the visual viewport instead; that is not emulated here.

/** The share of the window the keyboard takes (a phone's keyboard is about 40 % of the height). */
export const KEYBOARD_SHARE = 0.4;
const SHORT_MS = 10_000;

/** The sheet's probe (issue 3008): what the page holds for its height, read after the keyboard closes. */
interface SheetProbe {
  variable: string;
  max: string;
  /** The inline `height` and `bottom` of the sheet: what a library wrote onto it, which beats the height classes. */
  inline: string;
  computed: number;
  maxHeight: string;
  parent: string;
  transition: string;
  animations: number;
  classes: string;
}

/** The height of the sheet in CSS pixels, or null when it is not shown. */
async function sheetHeight(sheet: Locator): Promise<number | null> {
  return (await boxesOf({ sheet })).sheet?.height ?? null;
}

/** The first field of the form takes the focus, as a tap gives it. */
export function focusField(field: Locator): Promise<boolean> {
  return field
    .focus({ timeout: SHORT_MS })
    .then(() => true)
    .catch(() => false);
}

/** The keyboard opens: the window shrinks. */
export async function openKeyboard(page: Page, full: View): Promise<void> {
  await page.setViewportSize({
    width: full.width,
    height: Math.round(full.height * (1 - KEYBOARD_SHARE)),
  });
}

/** Abbrechen, Sichern and the focused field of a sheet or a page form stand in the window that the keyboard leaves. */
export async function judgeAboveKeyboard(
  ctx: FlowContext,
  form: Locator,
  field: Locator,
): Promise<void> {
  const { page, check } = ctx;
  const view = await windowOf(page);
  const boxes = await boxesOf({
    cancel: form.getByRole("button", { name: "Abbrechen", exact: true }),
    save: form.getByRole("button", { name: /sichern/i }),
    field,
  });
  check(inViewCheck("keyboard: Abbrechen is in the window above the keyboard", boxes.cancel, view));
  check(inViewCheck("keyboard: Sichern is in the window above the keyboard", boxes.save, view));
  check(
    inViewCheck(
      "keyboard: the focused field is in the window above the keyboard",
      boxes.field,
      view,
    ),
  );
}

/** The window is the full one again: innerHeight and the visual viewport both match it (the keyboard is closed). */
async function windowRestored(page: Page, full: View): Promise<{ ok: boolean; measured: string }> {
  // The window the sheet reads (innerHeight, and the visual viewport it takes its height from) must be the full one again.
  const back = await page.evaluate(() => ({
    inner: window.innerHeight,
    visual: window.visualViewport?.height ?? null,
  }));
  const ok =
    Math.abs(back.inner - full.height) <= 1 &&
    Math.abs((back.visual ?? back.inner) - full.height) <= 1;
  return {
    ok,
    measured: `innerHeight ${back.inner} px, visual viewport ${back.visual ?? "none"} px, full ${full.height} px`,
  };
}

/** Diagnostic (issue 3008): the height variable of the sheet and its computed height, read in the page; null when unreadable. */
function probeSheet(sheet: Locator): Promise<SheetProbe | null> {
  return sheet
    .evaluate((el): SheetProbe => {
      const style = getComputedStyle(el);
      const parent = el.parentElement ? getComputedStyle(el.parentElement) : null;
      return {
        variable: (el as HTMLElement).style.getPropertyValue("--sheet-height"),
        max: (el as HTMLElement).style.getPropertyValue("--sheet-max"),
        inline: `height "${(el as HTMLElement).style.height}", bottom "${(el as HTMLElement).style.bottom}"`,
        computed: Math.round(parseFloat(style.height)),
        maxHeight: style.maxHeight,
        parent: parent ? `${parent.display} ${Math.round(parseFloat(parent.height))} px` : "none",
        transition: `${style.transitionProperty} ${style.transitionDuration}`,
        animations: el.getAnimations().length,
        classes: (el as HTMLElement).className.toString().slice(0, 200),
      };
    })
    .catch(() => null);
}

/** The probe as the check's detail names it, with the height once the window sends a resize event itself. */
function describeProbe(held: SheetProbe | null, nudged: number | null): string {
  if (held === null) return "no probe";
  const after = nudged === null ? "none" : `${Math.round(nudged)} px`;
  return `--sheet-height "${held.variable}", --sheet-max "${held.max}", inline ${held.inline}, computed ${held.computed} px, max-height ${held.maxHeight}, parent ${held.parent}, transition ${held.transition}, running animations ${held.animations}, classes "${held.classes}", after a resize event ${after}`;
}

/** One sheet of the keyboard check: its name as the dialog has it, and its first field, the one the keyboard opens for. */
export async function keyboardCheck(ctx: FlowContext, sheetName: string): Promise<void> {
  const { page, check, shot } = ctx;
  const sheet = layerOf(page, sheetName);
  const field = sheet.getByRole("textbox").first();
  const full = await windowOf(page);
  await settle(page);
  const sheetShown = await sheetHeight(sheet);
  check(
    boolCheck(
      `keyboard: the sheet "${sheetName}" is shown with a text field`,
      sheetShown !== null && (await field.count()) > 0,
      sheetShown === null ? "the sheet is not shown" : `sheet ${Math.round(sheetShown)} px high`,
    ),
  );
  const focused = await focusField(field);
  check(
    boolCheck(
      "keyboard: the first field of the sheet takes the focus",
      focused,
      focused ? "focused" : "not focusable",
    ),
  );
  // The focus can change the content (a field that loses it shows its error): the height to keep is the one with the focus in
  // place and the keyboard not yet up.
  await settle(page);
  const sheetBefore = await sheetHeight(sheet);
  await openKeyboard(page, full);
  // A real keyboard takes a moment to come up, and the height of the sheet slides to its new size: the keeper looks at the
  // window once both have stopped, so the judge does too.
  await settle(page);
  await judgeAboveKeyboard(ctx, sheet, field);
  check(focusCheck(await focusOf(page)));
  await shot("keyboard-open");
  // The keyboard closes: the window is the full one again, and the sheet keeps its height.
  await page.setViewportSize(full);
  await settle(page);
  const restore = await windowRestored(page, full);
  check(
    boolCheck(
      "keyboard: the window is full again after the keyboard closes",
      restore.ok,
      restore.measured,
    ),
  );
  const sheetAfter = await sheetHeight(sheet);
  // Diagnostic (issue 3008): the probe tells a height the window events did not reach from a sheet that takes another height.
  const held = await probeSheet(sheet);
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await settle(page);
  const nudged = await sheetHeight(sheet);
  const kept = heightCheck(sheetBefore ?? 0, sheetAfter ?? 0);
  check({
    ...kept,
    name: `keyboard: the sheet "${sheetName}" keeps its height after the keyboard closes`,
    detail: `${kept.detail ?? "the same height"}; probe: ${describeProbe(held, nudged)}`,
  });
  await shot("keyboard-closed");
}
