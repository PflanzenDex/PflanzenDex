import { useCallback, useRef, useState, type MouseEvent, type Ref } from "react";
import { useFocusNear } from "@/shared/feedback/undo-row/use-focus-near";

/**
 * Counts the taps in the app: a control that writes remembers the count of its own press, so a later tap anywhere else
 * (the confirm of a dialog, the save of a sheet) means that it is not the control tapped for the write that follows.
 */
let presses = 0;
if (typeof document !== "undefined") document.addEventListener("click", () => (presses += 1), true);

/**
 * The ref of a control that writes: when the write takes the control away (a completed row, a request that is answered)
 * while it holds the focus, the focus goes to what took its place, never to the body (US-QS-32, `useFocusNear`). It
 * forwards to the caller's own ref. `enabled` is off for a control that writes nothing.
 */
export function useKeptFocus<E extends HTMLElement>(ref: Ref<E>, enabled: boolean) {
  const own = useRef<E>(null);
  useFocusNear(own, enabled);
  return useCallback(
    (node: E | null) => {
      own.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );
}

/**
 * Which control shows that a write runs (US-QS-32, SG-BTN-04). Controls that share one running flag (the rows of a list,
 * the buttons of a card) all get `writing`; the one pressed last before the write began is the tapped one and shows the
 * pending look, the others stay as they are. All of them hold a second press. `then` is the click handler of the control:
 * it records the press, then runs the caller's own handler. A control that writes on a change (a select) calls `press`.
 */
export function useTappedWrite(writing: boolean) {
  const [own, setOwn] = useState(0);
  const [seen, setSeen] = useState({ writing: false, tapped: false });
  if (seen.writing !== writing) {
    setSeen({ writing, tapped: writing && own > 0 && own === presses });
    // The write is over: this press must not claim a later write that another control starts.
    if (!writing) setOwn(0);
  }
  const press = () => setOwn(++presses);
  return {
    tapped: writing && seen.tapped,
    press,
    then:
      <E extends Element>(onClick?: (event: MouseEvent<E>) => void) =>
      (event: MouseEvent<E>) => {
        press();
        onClick?.(event);
      },
  };
}
