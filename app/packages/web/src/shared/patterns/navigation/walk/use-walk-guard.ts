import * as React from "react";
import { useLocation, useNavigate } from "react-router";
import type { UnsavedGuard } from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";
import { stackPageBelow } from "@/shared/patterns/responsive/unsaved-input-dialog/page-guard/use-page-guard";
import { preloadUnsavedQuestion } from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-question/unsaved-question";
import { useQuestion } from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-question/use-question";

/**
 * The unsaved input of a walked page (SG-FORM-06, issue 3467): its inline forms report it, and every way out that would
 * discard it asks first: a step to a neighbour and the other controls of the page (`beforeLeaving`), and the cancel of an
 * inline form (`useLayerLeave`, issue 3476). While there is input (`typed`), `WalkArea` listens for the ways out the
 * page does not offer itself. Only then: a sheet or a sub-page above the page listens for its own, and only one page can
 * be registered at a time. `below` is the address under the page, which a direct link gets first, so system Back has an
 * entry to ask on.
 */
export function useWalkGuard(below: string) {
  const navigate = useNavigate();
  const location = useLocation();
  const latest = React.useRef({ navigate, location, below });
  React.useLayoutEffect(() => {
    latest.current = { navigate, location, below };
  });
  const dirty = React.useRef(false);
  const reported = React.useRef(false);
  const [typed, setTyped] = React.useState(false);
  const question = useQuestion(dirty);
  // Stable, as the guard must stay the same object: a new one would drop what the forms reported.
  const { ask } = question;
  const guard = React.useMemo<UnsavedGuard>(
    () => ({
      setDirty: (value) => {
        // The two steps of `stackPageBelow` are the guard's own, no way out: the input counts from after them.
        dirty.current = false;
        if (value) {
          preloadUnsavedQuestion();
          const now = latest.current;
          stackPageBelow(now.navigate, now.location, now.below);
        }
        dirty.current = value;
        reported.current = value;
        setTyped(value);
      },
      leave: (action) => (dirty.current ? ask(action) : action()),
      setStepBack: () => undefined,
    }),
    [ask],
  );
  const beforeLeaving = (step: () => void) => (dirty.current ? question.ask(step) : step());
  /** The step after a discard did not leave the page after all (a refused write): the input is guarded again. */
  const keepGuarding = () => {
    dirty.current = reported.current;
  };
  return { guard, beforeLeaving, keepGuarding, typed, dirty, ...question };
}
