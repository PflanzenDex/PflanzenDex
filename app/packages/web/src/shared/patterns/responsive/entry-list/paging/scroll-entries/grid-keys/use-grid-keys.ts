import * as React from "react";
import { END_ROW } from "../list-end/list-end";
import {
  START,
  isGridKey,
  ownsArrows,
  placeOf,
  rove,
  rowsOf,
  targetOf,
  type Place,
} from "./grid-model";

/** A key press with a held modifier is no plain key of the grid: it is left to the browser and to assistive technology. */
const hasModifier = (e: KeyboardEvent) => e.shiftKey || e.altKey || e.ctrlKey || e.metaKey;

/** The attributes whose change can add or remove a control of a row. */
const WATCHED = ["tabindex", "disabled", "hidden", "inert"];

/**
 * The keyboard of an endless list (US-QS-08, SG-LIST-01; WAI-ARIA APG layout grid with a roving tabindex). The whole list is
 * one tab stop: its last focused control, or the first one. Up and Down move between the rows, Left and Right between the
 * controls of a row, Home and End to the first and the last row; the ends do not wrap, and Enter is left to the control.
 * A key that a field, a select or a slider uses itself stays with it. The focus on the last loaded entry calls `onLast`: the
 * next part is asked for, as it is on scrolling. A changed `resetKey` (a filter) forgets the last focused control.
 *
 * The list is read from the DOM, so a row holds any content, and a control that a row gets later (a part arrives, a button
 * appears) is taken into the grid by a MutationObserver before the next key. The `list` is the element with the grid role,
 * whose children are the rows (`role="row"`). A list in a closed area (a page behind a layer, `hidden` or `inert` around the
 * list) has its stop already, so it is one tab stop the moment the area opens.
 */
export function useGridKeys(
  list: React.RefObject<HTMLElement | null>,
  onLast: () => void,
  resetKey?: string | number,
): void {
  const last = React.useRef(onLast);
  React.useEffect(() => {
    last.current = onLast;
  }, [onLast]);
  // A layout effect: the list is one tab stop in the first frame, with no moment in which every control of it is a stop.
  React.useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    let place: Place = START;
    const observer = new MutationObserver(() => {
      rove(box, place);
      observer.takeRecords();
    });
    const focusIn = (e: FocusEvent) => {
      const target = e.target instanceof Element ? e.target : undefined;
      const at = target && placeOf(box, target);
      if (!target || !at) return;
      place = at;
      rove(box, place);
      const entries = rowsOf(box).filter((row) => !row.hasAttribute(END_ROW));
      if (entries.at(-1) === target.closest('[role="row"]')) last.current();
    };
    const keyDown = (e: KeyboardEvent) => {
      const from = e.target;
      if (e.defaultPrevented || hasModifier(e) || !isGridKey(e.key)) return;
      if (!(from instanceof Element) || ownsArrows(from)) return;
      if (from !== box && !placeOf(box, from)) return;
      const to = targetOf(box, from, e.key);
      // Left and Right of a row with one control do nothing, and the browser may keep them; the other keys are the grid's.
      const sideways = e.key === "ArrowLeft" || e.key === "ArrowRight";
      if (to || !sideways) e.preventDefault();
      to?.focus();
    };
    rove(box, place);
    observer.observe(box, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: WATCHED,
    });
    box.addEventListener("focusin", focusIn);
    box.addEventListener("keydown", keyDown);
    return () => {
      observer.disconnect();
      box.removeEventListener("focusin", focusIn);
      box.removeEventListener("keydown", keyDown);
    };
  }, [list, resetKey]);
}
