import * as React from "react";
import { windowHeight } from "./sheet.cramped";

/** The controls the keyboard of a phone is for: the same as the focus margin of `tokens.css` (`scroll-margin-bottom`, SG-FORM-02). */
const FIELDS = "input, select, textarea";

/**
 * How long after a change of the window the sheet is watched: its height slides for 0.32 s, and the measure of its heights takes
 * one frame more. A longer time would take the field in view again after the keeper scrolled away from it.
 */
const SETTLE_MS = 600;

/**
 * The sheet's height is its own when Vaul's pin does not serve (US-QS-15, US-QS-32, FX-36, issue 3032): Vaul writes an inline `height`
 * and `bottom` onto its content when the visual viewport changes while a field has the focus (`repositionInputs`). The inline
 * height beats the classes of the sheet. Two cases of it do harm, and the sheet takes it back at once, before the browser draws a
 * frame. The pin is higher than the window (a sheet of full height under a keyboard that shrinks the window, Android Chrome: the
 * field stays under the keyboard). Or the window is as high as it ever was while the sheet is open, so no keyboard is there (the
 * pin is left over from the time the keyboard was open: a sheet of 394 px was 256 px high after it). A pin that fits a window that
 * is lower than its highest stays: the sheet keeps the room it has, as it did before this hook, so a screen that resizes the
 * window with a field in focus keeps its frame. Vaul's `bottom` stays Vaul's, which lifts the sheet over a keyboard that leaves
 * the layout viewport as it is (iOS Safari).
 */
function useOwnHeight(sheet: HTMLElement | null, visible: number): void {
  // The highest the window has been while this sheet is open: the window without a keyboard.
  const seen = React.useRef<{ sheet: HTMLElement | null; peak: number }>({ sheet: null, peak: 0 });
  React.useLayoutEffect(() => {
    if (!sheet) return;
    if (seen.current.sheet !== sheet) seen.current = { sheet, peak: 0 };
    const check = () => {
      const now = windowHeight();
      const record = seen.current;
      record.peak = Math.max(record.peak, now);
      const pin = parseFloat(sheet.style.height);
      if (!Number.isNaN(pin) && (pin > now || now >= record.peak)) {
        sheet.style.removeProperty("height");
      }
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(sheet, { attributes: true, attributeFilter: ["style"] });
    return () => observer.disconnect();
  }, [sheet, visible]);
}

/** The field of the body that has the focus, or null: a button or a link is no cause to scroll. */
function focusedField(body: HTMLElement): HTMLElement | null {
  const active = document.activeElement;
  return active instanceof HTMLElement && body.contains(active) && active.matches(FIELDS)
    ? active
    : null;
}

/**
 * The field that has the focus stays in view when the window changes (SG-FORM-02, WCAG 2.4.11, FX-36, issue 3033). The browser
 * scrolls a field into view once, when it takes the focus, and a phone does it again when the keyboard has opened, in the layout of
 * that moment. The sheet needs a moment for its new height, and its scroll region ends higher than the browser knew, so the field
 * stayed under the lower edge. After a change of the window height, each frame of the slide to the new height takes the field in
 * view again, with the margin of 1.5 rem that `tokens.css` gives a focused field (`scroll-margin-bottom`). Nothing runs without a
 * change of the window, so the scroll of the keeper is left alone.
 */
function useFieldInView(body: HTMLElement | null, visible: number): void {
  const last = React.useRef<{ body: HTMLElement | null; height: number } | null>(null);
  React.useLayoutEffect(() => {
    const before = last.current;
    last.current = { body, height: visible };
    if (!body || before?.body !== body || before.height === visible) return;
    const reveal = () =>
      focusedField(body)?.scrollIntoView({ block: "nearest", behavior: "instant" });
    reveal();
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(reveal) : null;
    resize?.observe(body);
    const stop = setTimeout(() => resize?.disconnect(), SETTLE_MS);
    return () => {
      clearTimeout(stop);
      resize?.disconnect();
    };
  }, [body, visible]);
}

/**
 * What the keyboard of a phone must not change at a sheet with a field (US-QS-32, FX-36, SG-FORM-02): the sheet keeps its own
 * height, and the field that has the focus stays in view. `sheet` is the sheet's element, `body` its scroll region, `visible`
 * the height of the visible window.
 */
export function useKeyboardSafe(
  sheet: HTMLElement | null,
  body: HTMLElement | null,
  visible: number,
): void {
  useOwnHeight(sheet, visible);
  useFieldInView(body, visible);
}
