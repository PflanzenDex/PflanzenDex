import { useLayoutEffect, type RefObject } from "react";

// No text field: a focus it gets without a tap would open the phone's keyboard.
const FOCUSABLE =
  "button, select, input[type='checkbox'], input[type='radio'], a[href], [tabindex]:not([tabindex='-1'])";
const UNREACHABLE = "[inert], [hidden], [aria-hidden='true'], details:not([open])";

/** The first control of `area` (or `area` itself) that the keeper can reach. */
function firstControl(area: Element | null | undefined): HTMLElement | undefined {
  if (!area) return undefined;
  const all = [area, ...area.querySelectorAll(FOCUSABLE)];
  return all.find(
    (el): el is HTMLElement =>
      el instanceof HTMLElement &&
      el.matches(FOCUSABLE) &&
      !el.matches(":disabled") &&
      !el.closest(UNREACHABLE) &&
      (el.checkVisibility?.() ?? true),
  );
}

/** Where `node` stands in each of its ancestors; read while it is still in the page. */
function placeOf(node: Element): { parent: Element; index: number }[] {
  const places: { parent: Element; index: number }[] = [];
  for (let el = node; el.parentElement; el = el.parentElement) {
    places.push({ parent: el.parentElement, index: [...el.parentElement.children].indexOf(el) });
  }
  return places;
}

/**
 * Focuses what now stands where the removed control stood: in the nearest ancestor that is left, the content at the same
 * position, else the last one, else the ancestor's first control. It never leaves the main content or the dialog.
 */
function focusWhatTookItsPlace(places: { parent: Element; index: number }[]) {
  const active = document.activeElement;
  if (active !== null && active !== document.body) return;
  for (const { parent, index } of places) {
    if (!parent.isConnected) {
      // A layer that closed gives the focus back itself: nothing behind it is picked here.
      if (parent.matches("[role='dialog'], [role='alertdialog']")) return;
      continue;
    }
    const target =
      firstControl(parent.children[index] ?? parent.lastElementChild) ?? firstControl(parent);
    if (target) return target.focus({ preventScroll: true });
    if (parent.matches("main, [role='dialog']")) return;
  }
}

/**
 * When `control` goes away while it holds the focus, the focus goes to the row or control it belonged to, not to the body
 * (US-QS-15, WCAG 2.4.3): the row as it is again after the undo, the next row when the row left. A focus that another
 * element holds then stays, and so does a caller's own target (`useReturnFocus`, `ChangeLine`), which is set first.
 * `enabled` is `false` for a caller that decides itself, also when it decides to move nothing.
 */
export function useFocusNear(control: RefObject<HTMLElement | null>, enabled: boolean): void {
  // The cleanup of a layout effect runs while the control is still in the page and holds the focus, before it is removed.
  useLayoutEffect(() => {
    const node = control.current;
    return () => {
      if (!enabled || node === null || document.activeElement !== node) return;
      const places = placeOf(node);
      queueMicrotask(() => focusWhatTookItsPlace(places));
    };
  }, [control, enabled]);
}
