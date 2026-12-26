import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Router, UNSAFE_createBrowserHistory as createBrowserHistory } from "react-router";
import type { HeldHistory } from "../../leave-gate/leave-gate";

// The transition logic loads after the shell is painted instead of with it (DS-08); until then a view change is plain.
const load = () => import("../view-transitions").then((m) => m.createTransitions());

/**
 * The browser router with a slide of the main content on a view change (US-QS-14, progressive enhancement). A page pushed
 * below a tab slides in and out again on Back, a switch between tabs cuts, and a photo viewer grows from its thumbnail.
 * It behaves like `BrowserRouter` (history, transition state) and only wraps the update in a view transition where
 * the browser has one and the person has not asked for less motion. It hands the action and the step of the history to
 * the transition logic, which picks the direction. Focus and announcements stay with `RouteFocus`.
 */
export function TransitionRouter({ children }: { children: ReactNode }) {
  const history = useRef<ReturnType<typeof createBrowserHistory>>(null);
  history.current ??= createBrowserHistory({ v5Compat: true });
  const h = history.current;
  const [state, setState] = useState({ action: h.action, location: h.location });
  const shown = useRef(state.location);
  // The last change of the history. A view transition runs its update one frame after it was asked for, and a Back in that
  // frame is applied first: the late callback of the push must then show the address the history is at now, not its own
  // (US-QS-32, SG-NAV-05).
  const latest = useRef(state);
  const transitions = useRef<Awaited<ReturnType<typeof load>> | null>(null);

  useEffect(() => {
    let alive = true;
    void load().then((t) => {
      if (alive) transitions.current = t;
    });
    return () => {
      alive = false;
    };
  }, []);

  useLayoutEffect(
    () =>
      h.listen((next) => {
        // A page with unsaved input keeps a Back or Forward off the screen and asks first (`holdShownStep`, SG-FORM-06).
        if ((h as HeldHistory).holds?.(next.action)) return;
        latest.current = next;
        const apply = () => startTransition(() => setState(latest.current));
        const how = { action: next.action, delta: next.delta };
        if (!transitions.current?.run(shown.current, next.location, apply, how)) apply();
      }),
    [h],
  );

  useEffect(() => {
    shown.current = state.location;
    transitions.current?.settle();
  }, [state]);

  return (
    <Router location={state.location} navigationType={state.action} navigator={h}>
      {children}
    </Router>
  );
}
