import { useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from "react";

/** The column as tall as the list, the frame that stands in it (sticky) and the empty box as tall as the room the bars take below. */
export type StripParts = {
  column: RefObject<HTMLElement | null>;
  frame: RefObject<HTMLElement | null>;
  room: RefObject<HTMLElement | null>;
};

/** What holds the strip still while a finger is on it, and lets it follow the page again. */
export type Grip = { hold: () => void; release: () => void };

/** What a held frame has set by hand, taken off again on release. */
const HELD = ["position", "top", "left", "width"] as const;

/**
 * The top and bottom edge (viewport px) the strip may stand in. On a page it is where the strip sticks (its own `top`: the bars
 * on top, the safe area) down to the room the bottom bar takes; in a sheet or a dialog (a marked scroll region around the list)
 * it is that region, as far as it is on screen.
 */
function edges(column: HTMLElement, frame: HTMLElement, room: HTMLElement): [number, number] {
  const region = column.closest("[data-scroll-region]");
  if (region) {
    const at = region.getBoundingClientRect();
    const { paddingTop, paddingBottom } = getComputedStyle(region);
    return [
      Math.max(0, at.top + (parseFloat(paddingTop) || 0)),
      Math.min(window.innerHeight, at.bottom - (parseFloat(paddingBottom) || 0)),
    ];
  }
  return [parseFloat(getComputedStyle(frame).top) || 0, window.innerHeight - room.offsetHeight];
}

/**
 * Sizes the frame to the part of the column, and so of the list, that is between the edges: never taller than the list, none
 * when the list is off screen. A column without a layout is left alone.
 */
function fit(column: HTMLElement, frame: HTMLElement, room: HTMLElement): void {
  const at = column.getBoundingClientRect();
  if (!(at.height > 0)) return;
  const [top, bottom] = edges(column, frame, room);
  const height = Math.max(0, Math.min(at.bottom, bottom) - Math.max(at.top, top));
  frame.style.height = `${height}px`;
}

/**
 * Keeps the frame where it is on screen (`position: fixed`), so that the letters stay under the finger while its jumps scroll
 * the page. A transformed ancestor (a sheet) is the origin of `fixed`: what that moved is taken back.
 */
function pin(frame: HTMLElement): void {
  const at = frame.getBoundingClientRect();
  const place = (top: number, left: number) => {
    Object.assign(frame.style, {
      position: "fixed",
      top: `${top}px`,
      left: `${left}px`,
      width: `${at.width}px`,
      height: `${at.height}px`,
    });
  };
  place(at.top, at.left);
  const now = frame.getBoundingClientRect();
  place(2 * at.top - now.top, 2 * at.left - now.left);
}

/** The events after which the list or the edges stand somewhere else; `scroll` does not bubble, so they are caught on the way down. */
const MOVES = ["scroll", "transitionend", "animationend"] as const;

/**
 * Keeps the strip as high as the visible part of the list (SG-LIST-11, owner decision 2026-12-23, issue 3176). CSS holds its top
 * (`position: sticky`); only the height is measured, after a scroll, a resize or a change of size, once per frame. `hold` pins the
 * frame where it is until `release`: the strip does not move or grow under a finger.
 */
export function useVisiblePart({ column, frame, room }: StripParts): Grip {
  const held = useRef(false);
  const update = useCallback(() => {
    if (held.current || !column.current || !frame.current || !room.current) return;
    fit(column.current, frame.current, room.current);
  }, [column, frame, room]);
  useLayoutEffect(() => {
    update();
    let pending = 0;
    const later = () => {
      pending ||= requestAnimationFrame(() => {
        pending = 0;
        update();
      });
    };
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(later) : null;
    // The column follows the list, `room` the bottom bar; the body changes its height when the list moves down or up.
    for (const el of [column.current, room.current, document.body]) if (el) resize?.observe(el);
    window.addEventListener("resize", later);
    for (const type of MOVES) document.addEventListener(type, later, { capture: true });
    return () => {
      cancelAnimationFrame(pending);
      resize?.disconnect();
      window.removeEventListener("resize", later);
      for (const type of MOVES) document.removeEventListener(type, later, { capture: true });
    };
  }, [update, column, room]);
  return useMemo(
    () => ({
      hold: () => {
        if (!frame.current) return;
        held.current = true;
        pin(frame.current);
      },
      release: () => {
        if (!held.current || !frame.current) return;
        held.current = false;
        for (const property of HELD) frame.current.style.removeProperty(property);
        update();
      },
    }),
    [frame, update],
  );
}
