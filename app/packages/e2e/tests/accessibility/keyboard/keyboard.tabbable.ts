/**
 * Every element a user can reach with Tab in the current view (visible, enabled, not inert). A composite widget has one Tab
 * stop, and its arrow keys reach its members with `tabindex="-1"` (US-QS-08). Only those members are excused: in a grid the
 * controls the grid itself took out of the Tab order (`data-grid-tab`, grid-model.ts), else tabs, radios, menu items and
 * options. Any other element with `tabindex="-1"` counts, and so does every member of a widget without a member as its stop.
 */
export function countTabbable(): string[] {
  const members: Readonly<Record<string, string>> = {
    grid: "[data-grid-tab]",
    tablist: '[role="tab"]',
    radiogroup: '[role="radio"], input[type="radio"]',
    menu: '[role^="menuitem"]',
    listbox: '[role="option"]',
  };
  const widgets = Object.keys(members)
    .map((role) => `[role="${role}"]`)
    .join(", ");
  const byArrowKeys = (el: Element) => {
    const widget = el.closest(widgets);
    const member = members[widget?.getAttribute("role") ?? ""];
    if (!widget || !member || el.getAttribute("tabindex") !== "-1" || !el.matches(member))
      return false;
    return [...widget.querySelectorAll('[tabindex="0"]')].some((stop) => stop.matches(member));
  };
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
