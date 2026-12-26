import { useRef, useState, type PointerEvent } from "react";

/**
 * How far a drag down must go to close the viewer (px), and how fast a shorter one must be (px per ms). Starting values,
 * assumption: a calm swipe over a third of a phone screen closes it, a quick flick of a thumb does too.
 */
export const DISMISS_DISTANCE = 96;
const DISMISS_SPEED = 0.6;
/** A flick shorter than this never closes, so a tap that slips is no swipe. */
const FLICK_MIN = 24;

type Drag = { y: number; at: number };

/**
 * The swipe down of the viewer (US-QS-32, SG-PHOTO-05): the photo follows the finger down, and a drag far enough, or fast
 * enough, calls `onDismiss`; otherwise it springs back. A drag up moves nothing. The control and the keys do the same without
 * a gesture (WCAG 2.5.1), so this is only the shortcut of the hand.
 */
export function useSwipeDown(onDismiss: () => void) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<Drag | null>(null);
  const finish = (y: number, cancelled: boolean) => {
    const start = drag.current;
    drag.current = null;
    setDragging(false);
    setOffset(0);
    if (!start || cancelled) return;
    const moved = y - start.y;
    const speed = moved / Math.max(1, performance.now() - start.at);
    if (moved >= DISMISS_DISTANCE || (moved >= FLICK_MIN && speed >= DISMISS_SPEED)) onDismiss();
  };
  return {
    offset,
    dragging,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        drag.current = { y: e.clientY, at: performance.now() };
        setDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        if (drag.current) setOffset(Math.max(0, e.clientY - drag.current.y));
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => finish(e.clientY, false),
      onPointerCancel: (e: PointerEvent<HTMLElement>) => finish(e.clientY, true),
    },
  };
}
