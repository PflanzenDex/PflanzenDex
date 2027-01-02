import type { MouseEvent, PointerEvent } from "react";
import {
  DRAG_SLOP_PX,
  SWIPE_SHARE,
  gestureDirection,
} from "@/shared/patterns/elements/swipe-card/swipe-gesture";

/** The strip at each side of the screen where a press is the edge swipe for Back, not ours (SG-TOUCH-04; starting value, assumption). */
export const EDGE_PX = 24;
/** How long a press stays still before it is a long press (starting value, assumption). */
export const LONG_PRESS_MS = 500;
/** A click that follows the release of a long press goes nowhere, when it comes within this time (ms). */
const CLICK_WINDOW_MS = 400;

/** Where a drag is: how far the row moved in px (signed: negative towards the left) and how near the threshold it is. */
export interface RowDrag {
  readonly shift: number;
  /** 0 at the press, 1 at the threshold of the swipe (40 % of the row width, starting value, assumption). */
  readonly progress: number;
}

/** The state of one press, kept in a ref: a press is no render, only the drag is. */
export interface Press {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  /** 1 when the trailing edge is on the right, -1 in a right-to-left row. */
  readonly towards: 1 | -1;
  /** `none` until the finger leaves the slop, then a horizontal swipe towards the trailing edge, or anything else. */
  lock: "none" | "swipe" | "other";
}

/** What the hook remembers between events. */
export interface Gesture {
  press: Press | null;
  timer: number | undefined;
  swallowClick: boolean;
  longPressed: boolean;
}

export const newGesture = (): Gesture => ({
  press: null,
  timer: undefined,
  swallowClick: false,
  longPressed: false,
});

/** Ends the wait for a long press. */
export function stopTimer(g: Gesture): void {
  window.clearTimeout(g.timer);
  g.timer = undefined;
}

/** The click that follows this release goes nowhere; a key press later is no swallowed click. */
export function swallowNextClick(g: Gesture): void {
  g.swallowClick = true;
  window.setTimeout(() => {
    g.swallowClick = false;
  }, 0);
}

/** A swipe may press the row's own control, which then shows the write (US-QS-32): that click goes through. */
export function fireSwipe(g: Gesture, onSwipe: () => void): void {
  g.swallowClick = false;
  onSwipe();
}

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** The press that a touch starts in the middle of the screen; `null` for a mouse and for the edge strips. */
export function startPress(e: PointerEvent<HTMLElement>): Press | null {
  if (e.pointerType === "mouse") return null;
  if (e.clientX < EDGE_PX || e.clientX > window.innerWidth - EDGE_PX) return null;
  const row = e.currentTarget;
  return {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    width: row.clientWidth,
    towards: getComputedStyle(row).direction === "rtl" ? -1 : 1,
    lock: "none",
  };
}

/**
 * The finger moves: `left` is true once, when it leaves the slop (the press is no tap and no long press from then on), and
 * `drag` is where the row stands while the press is a swipe towards the trailing edge. A vertical move and a move towards the
 * leading edge end the swipe for this press.
 */
export function movePress(
  press: Press,
  e: PointerEvent<HTMLElement>,
): { left: boolean; drag: RowDrag | null } {
  const dx = e.clientX - press.x;
  const dy = e.clientY - press.y;
  let left = false;
  if (press.lock === "none") {
    if (Math.hypot(dx, dy) < DRAG_SLOP_PX) return { left, drag: null };
    left = true;
    if (Math.abs(dy) > Math.abs(dx) || dx * press.towards < 0) press.lock = "other";
    else {
      press.lock = "swipe";
      // Keeps the drag when the finger leaves the row; touch has this already.
      if (typeof e.currentTarget.setPointerCapture === "function")
        e.currentTarget.setPointerCapture(e.pointerId);
    }
  }
  if (press.lock !== "swipe") return { left, drag: null };
  const along = clamp(dx * press.towards, 0, press.width);
  return {
    left,
    drag: {
      shift: along * press.towards,
      progress: Math.min(1, along / (SWIPE_SHARE * press.width)),
    },
  };
}

/** How a press ended: a tap, a drag that decides nothing, or a swipe past the threshold towards the trailing edge. */
export function releasePress(press: Press, e: PointerEvent<HTMLElement>): "tap" | "drag" | "swipe" {
  const dx = e.clientX - press.x;
  const dy = e.clientY - press.y;
  // A release past the slop is a drag even when no move event came before it.
  if (press.lock === "none" && Math.hypot(dx, dy) < DRAG_SLOP_PX) return "tap";
  if (press.lock === "other") return "drag";
  const decided = gestureDirection({ dx, dy, width: press.width, speed: 0 });
  return decided === (press.towards === 1 ? "right" : "left") ? "swipe" : "drag";
}

/**
 * The click after the release of a long press goes nowhere. The row may be gone by then (a long press changes the list), and
 * the release lands on what stands there now, a box that the click would toggle at once. The next press, or a cancelled
 * press, ends the wait; a click that does not come soon after the release is no part of it.
 */
export function swallowClickAfterRelease(): void {
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const end = () => {
    window.removeEventListener("pointerup", release, true);
    window.removeEventListener("pointercancel", end, true);
    window.removeEventListener("pointerdown", end, true);
  };
  const release = () => {
    end();
    window.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener("click", swallow, true), CLICK_WINDOW_MS);
  };
  window.addEventListener("pointerup", release, true);
  window.addEventListener("pointercancel", end, true);
  window.addEventListener("pointerdown", end, true);
}

/** A long press: the wait ends, the press is over (its release is no tap) and the click after the release goes nowhere. */
export function fireLongPress(g: Gesture, onLongPress: (() => void) | undefined): void {
  stopTimer(g);
  g.press = null;
  g.longPressed = true;
  onLongPress?.();
  swallowClickAfterRelease();
}

/** The press is over without a decision: the browser took the touch for a scroll. */
export function cancelPress(g: Gesture): void {
  stopTimer(g);
  g.press = null;
  g.swallowClick = false;
}

/** The click of a drag, or after a long press, goes nowhere: the button under the finger does not fire. */
export function swallowClick(g: Gesture, e: MouseEvent<HTMLElement>): void {
  if (!g.swallowClick) return;
  g.swallowClick = false;
  e.preventDefault();
  e.stopPropagation();
}
