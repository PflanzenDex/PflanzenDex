/**
 * Every element a user can reach with Tab in the current view (visible, enabled, not inert). A composite widget (a grid, a tab
 * list) has one Tab stop, and its members with `tabindex="-1"` are reached with the arrow keys (US-QS-08). A composite without
 * a Tab stop counts all of them, so it fails the walk.
 */
export function countTabbable(): string[] {
  const composite =
    '[role="grid"], [role="tablist"], [role="radiogroup"], [role="menu"], [role="listbox"]';
  const byArrowKeys = (el: Element) =>
    el.getAttribute("tabindex") === "-1" &&
    el.closest(composite)?.querySelector('[tabindex="0"]') != null;
  const selector =
    'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), ' +
    'textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
  return [...document.querySelectorAll<HTMLElement>(selector)]
    .filter((el) => el.checkVisibility({ visibilityProperty: true }) && !el.closest("[inert]"))
    .filter((el) => !byArrowKeys(el))
    .filter((el) => el.tagName !== "SUMMARY" || el.parentElement?.tagName === "DETAILS")
    .map(
      (el) =>
        `${el.tagName.toLowerCase()} "${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 40) ?? ""}"`,
    );
}
