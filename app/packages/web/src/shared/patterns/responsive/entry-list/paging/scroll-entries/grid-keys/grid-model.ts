/**
 * The model of the keyboard grid of an endless list (US-QS-08, SG-LIST-01): which rows and controls the grid has, which
 * control holds its one tab stop, and where an arrow key leads. It reads and writes the DOM of the list and nothing else, so
 * a row can hold any content: the controls are found, not declared.
 */

/** The attribute that gives a row its stable key, so the list finds its last row again after the entries change. */
export const ROW_KEY = "data-grid-key";

/** The mark of a control the grid has taken out of the tab order: a `tabindex` of -1 alone would look like a control that wants none. */
const TAKEN = "data-grid-tab";

/** The elements that can take the focus by a key: links, buttons, fields, summaries, editable areas and what sets a `tabindex`. */
const CONTROLS =
  'a[href], button, input:not([type="hidden"]), select, textarea, summary, [contenteditable]:not([contenteditable="false"]), [tabindex]';

/** The elements that use the arrow keys, Home and End for themselves: a field moves its caret, a choice its option, a slider its value. */
const OWNS_ARROWS =
  'textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="listbox"], [role="slider"], [role="spinbutton"], [role="radio"], [role="tab"], input:not([type="button"], [type="submit"], [type="reset"], [type="checkbox"], [type="image"], [type="file"], [type="hidden"], [type="color"])';

/** What the grid remembers of its last focused control: the row by key and by place, the control by place in its row. */
export type Place = { key: string | null; row: number; control: number };

export const START: Place = { key: null, row: 0, control: 0 };

/** The rows of the grid: the entries and the retry row, never the loader or the end marker. */
export function rowsOf(box: HTMLElement): HTMLElement[] {
  return Array.from(box.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && child.getAttribute("role") === "row",
  );
}

/**
 * A control of a row: not disabled, not in a closed part of its row, and not one its component keeps out of the tab order
 * with a `tabindex` of -1. A closed area around the whole row or list (a page behind a layer, a view that is not shown yet)
 * is a state of the whole list, not of this control: its controls stay in the grid, so the list has its one tab stop from
 * the first render and keeps it when the area opens.
 */
function isControl(el: HTMLElement, row: Element): boolean {
  if (el.matches(":disabled")) return false;
  const closed = el.closest("[hidden], [inert]");
  if (closed && row.contains(closed)) return false;
  return el.getAttribute("tabindex") !== "-1" || el.hasAttribute(TAKEN);
}

/** The controls of a row in reading order, seen or not. */
export function controlsOf(row: Element): HTMLElement[] {
  return Array.from(row.querySelectorAll<HTMLElement>(CONTROLS)).filter((el) => isControl(el, row));
}

/** Whether the browser draws the element: a control inside a closed area or with `display: none` cannot take the focus. */
function isShown(el: HTMLElement): boolean {
  if (el.closest("[hidden], [inert]")) return false;
  return typeof el.checkVisibility !== "function" || el.checkVisibility();
}

/** The controls of a row that can take the focus now. */
export function reachableOf(row: Element): HTMLElement[] {
  return controlsOf(row).filter(isShown);
}

/** Whether the target of a key press uses the arrow keys itself (a text field, a select, a slider, a radio button). */
export function ownsArrows(target: Element): boolean {
  return target.closest(OWNS_ARROWS) !== null;
}

/** The row of a place: the one with its key, else the one at its number, else the last row. */
function rowAt(rows: readonly HTMLElement[], place: Place): number {
  const byKey =
    place.key === null ? -1 : rows.findIndex((row) => row.getAttribute(ROW_KEY) === place.key);
  return byKey >= 0 ? byKey : Math.min(place.row, rows.length - 1);
}

/** The numbers of the rows in the order the stop looks at them: the row at `start` and the rows after it, then the rows before it, nearest first. */
function inOrder(rows: readonly HTMLElement[], start: number): number[] {
  return [...rows.keys()]
    .filter((i) => i >= start)
    .concat([...rows.keys()].filter((i) => i < start).reverse());
}

/**
 * The control that holds the one tab stop: the remembered one, else the first of the next row that has one, else of the
 * nearest before. Only a control that can take the focus now counts, unless no control can (the list is in a closed area):
 * then the stop is the first control anyway, so the list is one stop in the moment its area opens.
 */
function stopOf(rows: readonly HTMLElement[], place: Place): HTMLElement | undefined {
  const start = rowAt(rows, place);
  for (const found of [reachableOf, controlsOf]) {
    for (const i of inOrder(rows, start)) {
      const controls = found(rows[i] as HTMLElement);
      if (controls.length > 0)
        return controls[i === start ? Math.min(place.control, controls.length - 1) : 0];
    }
  }
  return undefined;
}

function setStop(el: HTMLElement, on: boolean): void {
  const want = on ? "0" : "-1";
  if (el.getAttribute("tabindex") !== want) el.setAttribute("tabindex", want);
  if (!el.hasAttribute(TAKEN)) el.setAttribute(TAKEN, "");
}

/**
 * Gives the grid its one tab stop (roving tabindex): the control of `place` has a `tabindex` of 0, every other control of
 * every row has -1. The one exception is the row of the stop when it holds a control that uses the arrow keys itself (a
 * select, a text field): Left and Right cannot leave such a control, so all controls of that row stay in the Tab order
 * (2.1.1, US-QS-08). It sets an attribute only when it differs, so the call never makes a change of its own.
 */
export function rove(box: HTMLElement, place: Place): void {
  const rows = rowsOf(box);
  const stop = stopOf(rows, place);
  for (const row of rows) {
    const controls = controlsOf(row);
    const open = stop !== undefined && controls.includes(stop) && controls.some(ownsArrows);
    for (const control of controls) setStop(control, open || control === stop);
  }
}

/** Where a control stands: its row by key and number, its number among the controls of the row that can take the focus. */
export function placeOf(box: HTMLElement, target: Element): Place | undefined {
  const row = target.closest<HTMLElement>('[role="row"]');
  if (!row || row.parentElement !== box || !(target instanceof HTMLElement)) return undefined;
  const control = reachableOf(row).indexOf(target);
  if (control < 0) return undefined;
  return { key: row.getAttribute(ROW_KEY), row: rowsOf(box).indexOf(row), control };
}

/** The first control of the first row from `from` on (stepping by `step`) that has one. */
function firstControl(
  rows: readonly HTMLElement[],
  from: number,
  step: 1 | -1,
): HTMLElement | undefined {
  for (let i = from; i >= 0 && i < rows.length; i += step) {
    const found = reachableOf(rows[i] as HTMLElement)[0];
    if (found) return found;
  }
  return undefined;
}

type Move = { rows?: 1 | -1; controls?: 1 | -1; end?: "first" | "last" };

/** The keys of the grid and what they mean: a step of rows, a step of controls in the row, or the first or last row. */
const KEYS: Readonly<Record<string, Move>> = {
  ArrowDown: { rows: 1 },
  ArrowUp: { rows: -1 },
  ArrowRight: { controls: 1 },
  ArrowLeft: { controls: -1 },
  Home: { end: "first" },
  End: { end: "last" },
};

/** Whether a key is one of the grid. */
export const isGridKey = (key: string): boolean => key in KEYS;

/** The control the key leads to from the grid itself, which holds the focus after a retry: the first row for Down and Home, else the last. */
function enterFrom(rows: readonly HTMLElement[], key: string): HTMLElement | undefined {
  const first = key === "ArrowDown" || key === "Home";
  return first ? firstControl(rows, 0, 1) : firstControl(rows, rows.length - 1, -1);
}

/**
 * The control a key leads to from the control `from`, or nothing when the key stops there: the first and the last row, and
 * the first and the last control of a row, are the ends and do not wrap. A row without a control is passed over. Up and
 * Down land on the first control of the row, Home and End on the first control of the first and the last row.
 */
export function targetOf(box: HTMLElement, from: Element, key: string): HTMLElement | undefined {
  const move = KEYS[key];
  const rows = rowsOf(box);
  if (!move) return undefined;
  if (from === box) return enterFrom(rows, key);
  const row = from.closest<HTMLElement>('[role="row"]');
  if (!row || row.parentElement !== box) return undefined;
  if (move.controls) {
    const controls = reachableOf(row);
    return controls[controls.indexOf(from as HTMLElement) + move.controls];
  }
  if (move.rows) return firstControl(rows, rows.indexOf(row) + move.rows, move.rows);
  return move.end === "first" ? firstControl(rows, 0, 1) : firstControl(rows, rows.length - 1, -1);
}
