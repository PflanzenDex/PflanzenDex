import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { useReducedMotion } from "@/shared/platform/device/motion/use-reduced-motion";
import {
  LONG_PRESS_MS,
  cancelPress,
  fireLongPress,
  fireSwipe,
  movePress,
  newGesture,
  releasePress,
  startPress,
  stopTimer,
  swallowClick,
  swallowNextClick,
  type RowDrag,
} from "./use-row-swipe.press";

export interface RowSwipeOptions {
  /** A swipe towards the trailing edge ended past the threshold: the same write as the round check. */
  onSwipe: () => void;
  /** A press that stays still for `LONG_PRESS_MS`; the shortcut of a mode. A row without it has no long press. */
  onLongPress?: (() => void) | undefined;
  /** No gesture at all (a write runs, or the row is in another mode). */
  disabled?: boolean | undefined;
}

/**
 * The pointer side of a swipeable row (issue 2434, US-QS-18): a touch swipe past 40 % of the row width towards its trailing
 * edge calls `onSwipe`. A swipe under the threshold, one that ends in a vertical scroll, one towards the leading edge and one
 * that starts in the edge strip of the screen call nothing; the browser keeps the vertical pan (`touch-pan-y` on the row) and
 * cancels the press when it scrolls. A mouse never swipes (the round check is the way there). The row follows the finger
 * (`drag`), except under reduced motion. The threshold and the slop are those of the cards (`swipe-gesture`). A drag, and the
 * release of a long press, swallow the click that follows, so the button under the finger does not fire.
 */
export function useRowSwipe(options: RowSwipeOptions) {
  const reduced = useReducedMotion();
  const [drag, setDrag] = useState<RowDrag | null>(null);
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const g = useRef(newGesture());
  const longPress = () => fireLongPress(g.current, latest.current.onLongPress);
  useEffect(() => () => stopTimer(g.current), []);
  const down = (e: PointerEvent<HTMLElement>) => {
    Object.assign(g.current, { swallowClick: false, longPressed: false, press: null });
    stopTimer(g.current);
    if (options.disabled) return;
    g.current.press = startPress(e);
    if (g.current.press && options.onLongPress)
      g.current.timer = window.setTimeout(longPress, LONG_PRESS_MS);
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const press = g.current.press;
    if (!press || press.id !== e.pointerId) return;
    const moved = movePress(press, e);
    if (moved.left) {
      stopTimer(g.current);
      g.current.swallowClick = true;
    }
    if (moved.drag && !reduced) setDrag(moved.drag);
  };
  const up = (e: PointerEvent<HTMLElement>) => {
    const press = g.current.press;
    stopTimer(g.current);
    g.current.press = null;
    setDrag(null);
    if (g.current.longPressed) return swallowNextClick(g.current);
    if (!press || press.id !== e.pointerId) return;
    const ended = releasePress(press, e);
    if (ended === "tap") return;
    if (ended === "swipe") fireSwipe(g.current, latest.current.onSwipe);
    swallowNextClick(g.current);
  };
  const handlers = {
    onPointerDown: down,
    onPointerMove: move,
    onPointerUp: up,
    onPointerCancel: () => {
      cancelPress(g.current);
      setDrag(null);
    },
    onClickCapture: (e: MouseEvent<HTMLElement>) => swallowClick(g.current, e),
    // A long press on a touch screen opens the context menu of the browser; the long press of the row takes its place.
    onContextMenu: (e: MouseEvent<HTMLElement>) => {
      if (g.current.press !== null && latest.current.onLongPress) {
        e.preventDefault();
        longPress();
      } else if (g.current.longPressed) e.preventDefault();
    },
  };
  return { handlers, drag };
}
