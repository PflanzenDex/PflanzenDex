/**
 * What keeps the sideways swipe to itself (SG-TOUCH-08, US-QS-34). A component with a swipe of its own (the swipe card of a
 * deck, a swipeable row) says so with `data-keeps-swipe`; everything else is read from what it is.
 */
const KEEPERS = [
  "[data-keeps-swipe]",
  "input",
  "textarea",
  "select",
  '[contenteditable]:not([contenteditable="false"])',
  '[role="slider"]',
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="menu"]',
  '[role="listbox"]',
].join();

/** The layers that are in the document only while they are open: a sheet, a dialog, a menu, the photo viewer. */
const OPEN_LAYERS = '[role="dialog"], [role="alertdialog"], [role="menu"]';

/** A strip or table that has more to show to the side: the finger scrolls it, at its ends too. */
const scrollsSideways = (element: Element): boolean =>
  element.scrollWidth > element.clientWidth &&
  /^(auto|scroll)$/.test(window.getComputedStyle(element).overflowX);

/** Whether a sideways touch that starts on `target` belongs to something else than a swipe over `area`. */
export function keepsSwipe(target: EventTarget | null, area: Element): boolean {
  // React events bubble through a portal to the area, the DOM does not: what is drawn elsewhere is no part of it.
  if (!(target instanceof Node) || !area.contains(target)) return true;
  if (window.getSelection()?.isCollapsed === false) return true;
  // Nothing changes behind an open layer; a layer that holds the area itself is where the area lives.
  if ([...document.querySelectorAll(OPEN_LAYERS)].some((layer) => !layer.contains(area)))
    return true;
  let element = target instanceof Element ? target : target.parentElement;
  for (; element; element = element.parentElement) {
    if (element.matches(KEEPERS) || scrollsSideways(element)) return true;
    if (element === area) break;
  }
  return false;
}
