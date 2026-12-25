import { useRef, type PointerEvent } from "react";
import { gestureDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";

/** A touch that starts this close to a side edge of the window is the system's back gesture (starting value, assumption). */
export const EDGE_PX = 24;

type Start = { id: number; x: number; y: number; time: number };

/**
 * A sideways swipe of a finger or pen over a box, as a shortcut for a button that does the same (US-QS-08, WCAG 2.5.1). The
 * box leaves the up and down scrolling to the browser (`touch-pan-y`), and a touch at a side edge of the window stays the
 * system's. The distance and speed that count are those of a card swipe (`gestureDirection`).
 */
export function useSideSwipe(onSwipe: (direction: "left" | "right") => void) {
  const start = useRef<Start | null>(null);
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const atEdge = e.clientX < EDGE_PX || e.clientX > window.innerWidth - EDGE_PX;
      start.current =
        e.pointerType === "mouse" || atEdge
          ? null
          : { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp };
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const from = start.current;
      start.current = null;
      if (from?.id !== e.pointerId) return;
      const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
      const speed = Math.hypot(dx, dy) / Math.max(1, e.timeStamp - from.time);
      const width = e.currentTarget.clientWidth || window.innerWidth;
      const direction = gestureDirection({ dx, dy, width, speed });
      if (direction === "left" || direction === "right") onSwipe(direction);
    },
    onPointerCancel: () => {
      start.current = null;
    },
  };
}
