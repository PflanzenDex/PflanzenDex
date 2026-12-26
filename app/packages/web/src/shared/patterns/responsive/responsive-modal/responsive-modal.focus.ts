const TEXT_FIELD =
  "input:not([type='hidden']):not([disabled]), select:not([disabled]), textarea:not([disabled])";
// A close button marked `data-close`, and the handle of a sheet (`data-sheet-chrome`, US-QS-15), are chrome, not the content of
// the layer: they never count as the first control, nor does anything in the top bar (`data-top-bar`, US-QS-32).
const CONTROL = `${TEXT_FIELD}, button:not([disabled]):not([data-close]):not([data-sheet-chrome]), a[href], [tabindex]:not([tabindex='-1']):not([data-sheet-chrome])`;

/** A control inside a disclosure that is closed cannot take the focus: it is not the first control of the layer (issue 1939). */
const folded = (el: HTMLElement): boolean => {
  const details = el.closest("details:not([open])");
  return details !== null && !el.closest("summary");
};

/**
 * The text field a layer starts with, when its first control is one; otherwise `null` (US-QS-15, issue 1104). The actions of
 * a form bar (`data-form-bar`, SG-SHEET-04) and the primary action of a layer are chrome like the close button: they never
 * count, wherever the bar stands (the top bar of the sheet, or after the last field of a page form). A field inside a closed
 * disclosure never counts either: the focus would fail and fall to the first row (issue 1939, SG-SHEET-07).
 */
export function leadingTextField(layer: HTMLElement | null): HTMLElement | null {
  const first =
    Array.from(layer?.querySelectorAll<HTMLElement>(CONTROL) ?? []).find(
      (el) => !el.closest("[data-form-bar], [data-top-bar]") && !folded(el),
    ) ?? null;
  return first?.matches(TEXT_FIELD) ? first : null;
}

const COARSE = "(pointer: coarse)";

/** Does the device point with a finger? Without `matchMedia`, as in jsdom, the pointer is fine. */
const isTouch = (): boolean =>
  typeof window.matchMedia === "function" && window.matchMedia(COARSE).matches;

/**
 * Whether a layer opens on its title and not on its first field (SG-SHEET-07): it edits stored values and the device is a
 * touch device, where a focused field opens the keyboard by itself and selects the stored text.
 */
export const opensOnTitle = (editsStored: boolean): boolean => editsStored && isTouch();

/**
 * Focus on open for a layer (US-QS-15, issue 1028; US-QS-32, SG-SHEET-07): the title takes the focus, so no button inside a
 * layer gets it first (a stray Enter on "Freundschaft beenden" would end a friendship). A text field that comes first keeps the
 * focus in a form for typing something new, as the wish form starts in its species search (issue 902). Radix would focus the
 * first focusable element otherwise. A form that edits stored values (`editsStored`) opens on a touch device with the focus on its
 * title, with no ring (the title draws it for keyboard input only) and without the keyboard, so no stored text is selected.
 */
export function focusModalTitle(event: Event, editsStored = false): void {
  const modal = event.currentTarget as HTMLElement | null;
  const active = document.activeElement;
  event.preventDefault();
  // A part of the content that took the focus itself (the photo field of "Messen" after "Foto") keeps it.
  if (modal && active && active !== modal && modal.contains(active)) return;
  const field = opensOnTitle(editsStored) ? null : leadingTextField(modal);
  // The top bar stands before the fields in the DOM, so the container's own focus on open would take its close control: the
  // field is focused here, as the sheet's own rule does (`focusOnOpen`, which selects what a text field holds).
  if (field) {
    field.focus({ preventScroll: true });
    if (field instanceof HTMLInputElement) field.select();
    return;
  }
  const titleId = modal?.getAttribute("aria-labelledby");
  if (titleId) document.getElementById(titleId)?.focus();
}
