/** The gap an open panel keeps to the edges of the window, in px (US-QS-32, F-0209, SG-SHEET-02, issue 2700). */
const POPUP_EDGE_GAP = 16;

/** The least height of a panel that is cut to the room it has: one 44 px entry and the padding of the panel, in px. */
const POPUP_MIN_HEIGHT = 60;

/** The gap between the trigger and the panel (`mt-2`) when the browser does not tell it, in px. */
const POPUP_TRIGGER_GAP = 8;

/** The styles that a placement sets; each measure starts from the panel as its classes lay it out (below its trigger). */
const PLACED = [
  "transform",
  "position",
  "top",
  "left",
  "right",
  "width",
  "margin",
  "maxHeight",
  "overflowY",
  "overscrollBehavior",
] as const;

type Span = { top: number; bottom: number };

/** The part of the window a person sees, in the coordinates of `getBoundingClientRect`: the visual viewport when there is one (an open keyboard, pinch zoom), else the window. */
function visibleWindow(): Span {
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  return { top, bottom: top + (viewport?.height ?? window.innerHeight) };
}

/**
 * The lowest point `bottom` that the panel may reach: cut to every ancestor of the panel that scrolls or clips. The scroll
 * region of a sheet, a dialog or a pane cuts a panel that sticks out of it, so a panel that leaves the region is not inside
 * the window for the person (issue 2700).
 */
function clippedBottom(panel: HTMLElement, bottom: number): number {
  let lowest = bottom;
  for (let each = panel.parentElement; each && each !== document.body; each = each.parentElement) {
    if (/auto|scroll|hidden|clip/.test(getComputedStyle(each).overflowY))
      lowest = Math.min(lowest, each.getBoundingClientRect().bottom);
  }
  return lowest;
}

/** How far a box moves sideways to be `POPUP_EDGE_GAP` px inside both window edges, in px (0 when it is). */
function sidewaysShift(box: DOMRect): number {
  if (box.left < POPUP_EDGE_GAP) return POPUP_EDGE_GAP - box.left;
  if (box.right > window.innerWidth - POPUP_EDGE_GAP)
    return window.innerWidth - POPUP_EDGE_GAP - box.right;
  return 0;
}

type Side = { side: "below" | "above"; height: number };

/**
 * The side of the trigger for a panel of `height` px: below when it fits there, else above when it fits there, else the
 * side with more room, with the height cut to that room (the panel then scrolls). The room is never less than one entry.
 */
function chooseSide(room: { below: number; above: number }, height: number): Side {
  if (height <= room.below) return { side: "below", height };
  if (height <= room.above) return { side: "above", height };
  const side = room.above > room.below ? "above" : "below";
  return { side, height: Math.max(room[side], POPUP_MIN_HEIGHT) };
}

type Fixed = { left: number; top: number; width: number; maxHeight: number | null };

/**
 * Takes the panel out of its scroll regions: `position: fixed` is cut by no region, only a transformed ancestor (a centred
 * dialog, a sheet that slides) becomes its containing block instead of the window. The panel is put in a corner first
 * and measured there, and its coordinates are relative to what it measures, so any containing block gives the same result.
 */
function holdInWindow(panel: HTMLElement, at: Fixed): void {
  const style = panel.style;
  style.transform = "";
  style.position = "fixed";
  style.margin = "0";
  style.right = "auto";
  style.left = "0px";
  style.top = "0px";
  const origin = panel.getBoundingClientRect();
  style.width = `${at.width}px`;
  style.left = `${at.left - origin.left}px`;
  style.top = `${at.top - origin.top}px`;
  if (at.maxHeight === null) return;
  style.maxHeight = `${at.maxHeight}px`;
  style.overflowY = "auto";
  style.overscrollBehavior = "contain";
}

/**
 * Keeps an open panel inside the window (US-QS-32, F-0209, SG-SHEET-02, SG-TOUCH-01, issue 2700). The panel is aligned to
 * its trigger and sits below it; sideways it moves until it is `POPUP_EDGE_GAP` px inside both window edges. When it also
 * fits below the trigger inside the visible window (the visual viewport) and inside every scroll region around it, it stays
 * there. Otherwise it leaves the flow (`holdInWindow`) and goes above the trigger when it fits there, else to the side with
 * more room, cut to that room, so that its entries scroll and stay reachable. Everything is reset before each measure,
 * so placements never add up; the width stays, because `popupPanelClass` caps it at 100vw minus 32 px.
 */
export function placeInWindow(panel: HTMLElement): void {
  const scrolled = panel.scrollTop;
  for (const name of PLACED) panel.style[name] = "";
  const box = panel.getBoundingClientRect();
  const shift = sidewaysShift(box);
  // The panel hangs from its root (`relative inline-block`), which is as big as the trigger.
  const anchor = (panel.parentElement ?? panel).getBoundingClientRect();
  const gap = Number.parseFloat(getComputedStyle(panel).marginTop) || POPUP_TRIGGER_GAP;
  const win = visibleWindow();
  const below = anchor.bottom + gap;
  if (below + box.height <= clippedBottom(panel, win.bottom) - POPUP_EDGE_GAP) {
    if (shift !== 0) panel.style.transform = `translateX(${shift}px)`;
    return;
  }
  const room = {
    below: win.bottom - POPUP_EDGE_GAP - below,
    above: anchor.top - gap - (win.top + POPUP_EDGE_GAP),
  };
  const { side, height } = chooseSide(room, box.height);
  const top = side === "below" ? below : anchor.top - gap - height;
  holdInWindow(panel, {
    left: box.left + shift,
    top,
    width: box.width,
    maxHeight: height < box.height ? height : null,
  });
  panel.scrollTop = scrolled;
}
