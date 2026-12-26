import * as React from "react";
import { startDrag, type Drag, type Session } from "./sheet.handle-drag";

/** How far a finger goes before the gesture is a drag of the sheet or a scroll of the content (starting value, assumption). */
const SLOP_PX = 8;

/** A gesture of one finger on the content: where it began, and what it turned out to be. */
type Gesture = {
  x: number;
  y: number;
  atTop: boolean;
  session: Session | null;
  scroll: boolean;
  /** The swipe grew the sheet to full height: the content does not scroll under the rest of it. */
  grown: boolean;
};

/** Whether the content under the finger is scrolled to its top: every scroll region around the target, up to the sheet. */
function scrolledToTop(target: Element, sheet: HTMLElement | null): boolean {
  for (let el: Element | null = target; el && el !== sheet; el = el.parentElement)
    if (el.hasAttribute("data-scroll-region") && el.scrollTop > 0) return false;
  return true;
}

/**
 * What the listeners read at each event: the current drag options and, at the opening height, the way to grow the sheet. `growing`: the
 * wheel has grown the sheet and the render that takes `grow` away has not come yet, so the turns in between grow nothing again.
 */
type Latest = {
  drag: React.RefObject<Drag>;
  grow: React.RefObject<(() => void) | undefined>;
  growing: React.RefObject<boolean>;
};

/** Whether a scroll region inside the body, around the target, still has room to scroll down: it takes the wheel before the sheet grows. */
function nestedRoomBelow(target: Element, body: HTMLElement): boolean {
  for (let el: Element | null = target; el && el !== body; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    const scrolls = overflowY === "auto" || overflowY === "scroll";
    if (
      scrolls &&
      el.scrollHeight > el.clientHeight &&
      el.scrollTop + el.clientHeight < el.scrollHeight - 1
    )
      return true;
  }
  return false;
}

/** One `touchmove` of a gesture: it grows the sheet, starts a drag of it, or leaves the content to scroll. */
function steer(gesture: Gesture, event: TouchEvent, latest: Latest): void {
  const touch = event.touches[0];
  if (gesture.scroll || !touch) return;
  if (gesture.grown) {
    event.preventDefault();
    return;
  }
  const dy = touch.clientY - gesture.y;
  const dx = touch.clientX - gesture.x;
  if (!gesture.session) {
    if (Math.max(Math.abs(dy), Math.abs(dx)) < SLOP_PX) return;
    const grow = latest.grow.current;
    if (dy < 0 && Math.abs(dy) > Math.abs(dx) && grow) {
      gesture.grown = true;
      event.preventDefault();
      grow();
      return;
    }
    const down = gesture.atTop && dy > 0 && Math.abs(dy) > Math.abs(dx);
    gesture.session = down ? startDrag(() => latest.drag.current, gesture.y + SLOP_PX) : null;
    if (!gesture.session) {
      gesture.scroll = true;
      return;
    }
  }
  event.preventDefault();
  gesture.session.move(touch.clientY);
}

/** The first finger of a touch that has one finger only: where it is, and whether the content is at its top. */
function begin(event: TouchEvent, body: HTMLElement): Gesture | null {
  const touch = event.touches[0];
  if (event.touches.length !== 1 || touch === undefined) return null;
  return {
    x: touch.clientX,
    y: touch.clientY,
    atTop: scrolledToTop(event.target as Element, body.parentElement),
    session: null,
    scroll: false,
    grown: false,
  };
}

/** Puts the listeners of the swipe and the wheel on the body of the sheet; returns the way to take them off. */
function listen(body: HTMLElement, latest: Latest): () => void {
  let gesture: Gesture | null = null;
  const start = (event: TouchEvent) => {
    gesture = begin(event, body);
  };
  const move = (event: TouchEvent) => {
    if (gesture) steer(gesture, event, latest);
  };
  const end = (cancelled: boolean) => () => {
    gesture?.session?.end(cancelled);
    gesture = null;
  };
  const wheel = (event: WheelEvent) => {
    const grow = latest.grow.current;
    if (event.deltaY <= 0 || !grow) return;
    // A scroll region inside the content that can still scroll takes the turn; the sheet grows when none is left.
    if (event.target instanceof Element && nestedRoomBelow(event.target, body)) return;
    event.preventDefault();
    if (latest.growing.current) return;
    latest.growing.current = true;
    grow();
  };
  const finish = end(false);
  const cancel = end(true);
  body.addEventListener("touchstart", start, { passive: true });
  body.addEventListener("touchmove", move, { passive: false });
  body.addEventListener("touchend", finish);
  body.addEventListener("touchcancel", cancel);
  body.addEventListener("wheel", wheel, { passive: false });
  return () => {
    body.removeEventListener("touchstart", start);
    body.removeEventListener("touchmove", move);
    body.removeEventListener("touchend", finish);
    body.removeEventListener("touchcancel", cancel);
    body.removeEventListener("wheel", wheel);
    gesture?.session?.end(true);
  };
}

/**
 * What a swipe on the content of a sheet does (US-QS-15, owner decision 2026-11-23, issue 2418; US-QS-32, SG-SHEET-02; as iOS
 * and Maps do it). A swipe up at the opening height (`grow` is given) first grows the sheet to full height, and the content does
 * not scroll under that swipe; the next one scrolls it. A downward swipe at the top of the content drags the sheet by the same
 * rules as the handle (it snaps to the opening or full height, a long drag down closes it); in any other case, and for a
 * sideways swipe, the content scrolls as it always did and the sheet does not move. The wheel does the same as the swipe up: the
 * first turn down at the opening height grows the sheet. The drag and the growth claim the touch (`touchmove` is not passive), so
 * the browser does not scroll under them. The code is in the lazy chunk of the sheet.
 */
export function useContentSwipe(
  drag: Drag,
  body: HTMLElement | null,
  grow: (() => void) | undefined,
): void {
  const latest = React.useRef<Latest>({
    drag: { current: drag },
    grow: { current: grow },
    growing: { current: false },
  });
  // In the commit that draws the new height: a turn of the wheel right after it already scrolls the content.
  React.useLayoutEffect(() => {
    latest.current.drag.current = drag;
    latest.current.grow.current = grow;
    if (!grow) latest.current.growing.current = false;
  });
  React.useEffect(() => (body ? listen(body, latest.current) : undefined), [body]);
}
