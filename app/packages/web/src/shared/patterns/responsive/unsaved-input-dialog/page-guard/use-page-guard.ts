import * as React from "react";
import { useLocation, useNavigate, type Location, type NavigateFunction } from "react-router";
import { keptFocus, pushedFrom } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import type { UnsavedGuard } from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";
import { preloadUnsavedQuestion } from "../unsaved-question/unsaved-question";
import { useQuestion } from "../unsaved-question/use-question";
import { historyIndex, useLeaveListeners } from "./use-leave-listeners";

/**
 * A direct link or a reload in a new tab has no entry of the app below the page, so system Back would leave the app without
 * a question. Then the address `below` goes under it, and the page is pushed on top as if it had been opened from there.
 * Nothing happens where an entry of the app lies below already.
 */
export function stackPageBelow(navigate: NavigateFunction, at: Location, below: string): void {
  if (historyIndex(window.history.state) !== 0) return;
  const { pathname, search, hash } = at;
  const [under = below] = below.split("?", 1);
  void navigate(below, { replace: true });
  void navigate(
    { pathname, search, hash },
    { state: { ...pushedFrom(under), ...keptFocus(at.state) } },
  );
}

/** The state of `PageGuard`: what the form reports, the guarded step back, and the question. */
export function usePageGuard(onBack: () => void, parentSearch: string) {
  const navigate = useNavigate();
  const location = useLocation();
  const latest = React.useRef({ navigate, location, onBack, parentSearch });
  React.useLayoutEffect(() => {
    latest.current = { navigate, location, onBack, parentSearch };
  });
  const dirty = React.useRef(false);
  const question = useQuestion(dirty);
  const { ask } = question;
  useLeaveListeners(dirty, ask);
  const form = React.useMemo<UnsavedGuard>(
    () => ({
      setDirty: (next) => {
        // The two steps of `stackPageBelow` are the guard's own, no way out: the input counts from after them.
        dirty.current = false;
        if (!next) return;
        preloadUnsavedQuestion();
        const now = latest.current;
        stackPageBelow(now.navigate, now.location, `${now.location.pathname}${now.parentSearch}`);
        dirty.current = true;
      },
      leave: (action) => (dirty.current ? ask(action) : action()),
      setStepBack: () => undefined,
    }),
    [ask],
  );
  const back = () => form.leave(() => latest.current.onBack());
  return { ...question, form, back };
}
