import { useState, useSyncExternalStore, type PointerEvent } from "react";
import { gestureDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import { keepsSwipe } from "./keeps-swipe";

/** A touch that starts this close to a side edge of the window is the system's back gesture (starting value, assumption). */
export const EDGE_PX = 24;
/** How long after a swipe the click of the same pen may still arrive (starting value, assumption). */
const CLICK_MS = 400;

/** The step a swipe asks for: to the left is the next one, mirrored in a right-to-left language (SG-MOTION-10). */
export type SwipeStep = "next" | "previous";

type Touch = Pick<
  globalThis.PointerEvent,
  "pointerId" | "pointerType" | "isPrimary" | "clientX" | "clientY" | "timeStamp" | "target"
>;
type Start = { id: number; x: number; y: number; time: number };

/** Whether the page is zoomed by pinch: a sideways touch then moves the zoomed view. */
const isZoomed = (): boolean => (window.visualViewport?.scale ?? 1) > 1.01;

const watchZoom = (changed: () => void) => {
  window.visualViewport?.addEventListener("resize", changed);
  return () => window.visualViewport?.removeEventListener("resize", changed);
};

/** `isZoomed` for a render: the area gives the sideways touch back to the browser while the page is zoomed. */
export const useZoomed = (): boolean => useSyncExternalStore(watchZoom, isZoomed);

/** The browser sends a click after the swipe of a pen: it is no tap. A click of a key or of code (`detail` 0) passes. */
function swallowClick(): void {
  const stop = (event: MouseEvent) => {
    if (event.detail === 0) return;
    event.preventDefault();
    event.stopPropagation();
    done();
  };
  const done = () => {
    window.clearTimeout(timer);
    window.removeEventListener("click", stop, true);
    window.removeEventListener("pointerdown", done, true);
  };
  window.addEventListener("click", stop, true);
  window.addEventListener("pointerdown", done, true);
  const timer = window.setTimeout(done, CLICK_MS);
}

/**
 * One sideways swipe of a finger or pen over an area, told by its pointer events. It counts neither for a mouse, nor at a side
 * edge of the window (the system's), on a zoomed page, with a second finger or on an element that keeps the sideways swipe
 * (`keepsSwipe`). The distance and speed that count are those of a card swipe (`gestureDirection`).
 */
export function createSideSwipe() {
  let start: Start | null = null;
  const second = (other: globalThis.PointerEvent) => {
    if (other.pointerId !== start?.id) start = null;
  };
  const cancel = () => {
    start = null;
    window.removeEventListener("pointerdown", second, true);
  };
  return {
    cancel,
    down(event: Touch, area: Element) {
      cancel();
      const edge = event.clientX < EDGE_PX || event.clientX > window.innerWidth - EDGE_PX;
      if (event.pointerType === "mouse" || !event.isPrimary || edge || isZoomed()) return;
      if (keepsSwipe(event.target, area)) return;
      start = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
      window.addEventListener("pointerdown", second, true);
    },
    up(event: Touch, area: Element, onStep: (step: SwipeStep) => void) {
      const from = start;
      cancel();
      if (from?.id !== event.pointerId || isZoomed()) return;
      const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
      const speed = Math.hypot(dx, dy) / Math.max(1, event.timeStamp - from.time);
      const width = area.clientWidth || window.innerWidth;
      const direction = gestureDirection({ dx, dy, width, speed });
      if (direction !== "left" && direction !== "right") return;
      swallowClick();
      const rtl = area.closest("[dir]")?.getAttribute("dir") === "rtl";
      onStep(direction === (rtl ? "right" : "left") ? "next" : "previous");
    },
  };
}

/**
 * A sideways swipe over a box, as a shortcut for a control that does the same (US-QS-08, US-QS-34, WCAG 2.5.1). Spread the
 * handlers on the box and give it `touch-pan-y touch-pinch-zoom` while the page is not zoomed (`useZoomed`), so the browser
 * keeps the up and down scrolling and the pinch.
 */
export function useSideSwipe(onStep: (step: SwipeStep) => void) {
  const [swipe] = useState(createSideSwipe);
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => swipe.down(e, e.currentTarget),
    onPointerUp: (e: PointerEvent<HTMLElement>) => swipe.up(e, e.currentTarget, onStep),
    onPointerCancel: swipe.cancel,
  };
}
