import * as React from "react";
import { useLocation, useNavigate, type Location, type NavigateFunction } from "react-router";
import { keptFocus, pushedFrom } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import type { UnsavedGuard } from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";
import { preloadUnsavedQuestion } from "../unsaved-question/unsaved-question";
import { historyIndex, useLeaveListeners } from "./use-leave-listeners";

/** The question of a page: the step that waits for the answer, and the control that had the focus when it was asked. */
function useQuestion(dirty: React.RefObject<boolean>) {
  const [asking, setAsking] = React.useState(false);
  const step = React.useRef<(() => void) | null>(null);
  const opener = React.useRef<HTMLElement | null>(null);
  const ask = React.useCallback((next: () => void) => {
    if (!step.current) opener.current = document.activeElement as HTMLElement | null;
    step.current = next;
    setAsking(true);
  }, []);
  const keep = () => {
    step.current = null;
    setAsking(false);
  };
  const discard = () => {
    const next = step.current;
    step.current = null;
    opener.current = null;
    dirty.current = false;
    setAsking(false);
    next?.();
  };
  // "Weiter bearbeiten" and Escape: the focus goes back to where it was, once the dialog is gone (WCAG 2.4.3).
  React.useEffect(() => {
    if (asking || !opener.current) return;
    if (opener.current.isConnected) opener.current.focus();
    opener.current = null;
  }, [asking]);
  return { asking, ask, keep, discard };
}

/**
 * A direct link or a reload in a new tab has no entry of the app below the page, so system Back would leave the app without
 * a question. The page below goes under it, and the page is pushed on top as if it had been opened from there.
 */
function stackPageBelow(navigate: NavigateFunction, at: Location, parentSearch: string): void {
  const { pathname, search, hash } = at;
  void navigate({ pathname, search: parentSearch }, { replace: true });
  void navigate(
    { pathname, search, hash },
    { state: { ...pushedFrom(pathname), ...keptFocus(at.state) } },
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
        if (historyIndex(window.history.state) === 0)
          stackPageBelow(now.navigate, now.location, now.parentSearch);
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
