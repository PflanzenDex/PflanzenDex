// The view transition of a route change (US-QS-14), loaded after the shell is painted (DS-08).
import { motionReduced } from "@/shared/platform/device/motion/motion-setting";
import { RESUME_PLACE } from "@/shared/platform/routing/scroll-memory/tab-places";
import { isBesideList } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import { photoChange, sharedPhoto } from "./photo-transition";
import { isBackToTabStart, routeDirection, type How } from "./route-direction";

/** Longest wait for a lazy view before the transition starts anyway (starting value, assumption). */
const MAX_WAIT_MS = 300;
const ROOT = document.documentElement;

type Where = { pathname: string; state: unknown };

/** What a change of the history without a step is taken for: a push, which the tests of the first transition assume. */
const PUSH: How = { action: "PUSH", delta: 1 };

/** Reduced motion, by the device or by "Bewegung aus" (US-QS-33), starts no transition. */
const calm = () => !motionReduced();
const keepsFocus = (where: Where) =>
  (where.state as { keepFocus?: boolean } | null)?.keepFocus === true;
/** The page a tab brings back is part of the switch of the tab, so it cuts too (SG-NAV-02); Back out of it slides as ever. */
const broughtBack = (to: Where, how: How) =>
  how.action === "PUSH" && (to.state as Record<string, unknown> | null)?.[RESUME_PLACE] === true;
/**
 * A page beside its list (from 1024 px) has the mark `besideList`; only the mark makes it cut. `keepFocus` alone also says
 * that the focus stays (a walked card, a changed filter, a closed notice), and such a page slides back as any other.
 */
const besideList = (where: Where) => isBesideList(where.state);
/**
 * A switch inside a view keeps its place: a push onto an entry with `keepFocus` (a search shortcut) is no view change. Neither
 * is a change onto or off a page beside its list: its Back moves nothing, and so does a tap on its tab.
 */
const isViewChange = (from: Where, to: Where, how: How) =>
  from.pathname !== to.pathname &&
  !besideList(to) &&
  !(how.action === "PUSH" && keepsFocus(to)) &&
  !(how.action === "POP" && (how.delta ?? -1) < 0 && besideList(from));

/**
 * `run` wraps `apply` (which renders the new view) in a view transition and returns true; it returns false when nothing is
 * to be animated and the caller applies the change itself. `how` is what the history says about the change. A page pushed
 * below its tab slides in from the trailing edge and slides out again on Back (`data-route-transition` is `push` or `pop`
 * for the CSS, SG-MOTION-09), and on a tap on its tab (`isBackToTabStart`); a switch between tabs and a replaced entry cut;
 * a photo viewer that opens or closes at the same address grows from its thumbnail and shrinks back (`photo`,
 * SG-MOTION-04). `settle` tells it that the new view has been committed. The transition waits for that, but never longer
 * than `MAX_WAIT_MS`.
 */
export function createTransitions() {
  let settle = () => {};
  let current = 0;
  /** Renders the new view and resolves when it is committed, at the latest after `MAX_WAIT_MS`. */
  const rendered = (apply: () => void) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, MAX_WAIT_MS);
      settle = () => {
        clearTimeout(timer);
        resolve();
      };
      apply();
    });
  /** One view transition under a marker of the root. The marker and `after` go when it has finished or was skipped. */
  const start = (marker: string, update: () => Promise<void>, after?: () => void) => {
    const mine = ++current;
    ROOT.dataset.routeTransition = marker;
    const transition = document.startViewTransition(update);
    // A transition that the next one skipped ends late and must not take the marker of the next one with it.
    const done = () => {
      if (mine === current) delete ROOT.dataset.routeTransition;
      after?.();
    };
    transition.finished.then(done, done);
    // A skip rejects `ready` with an AbortError, which is expected; any other rejection is re-thrown and stays visible.
    transition.ready.catch((error: unknown) => {
      if ((error as { name?: unknown } | null)?.name !== "AbortError") throw error;
    });
  };
  return {
    settle: () => settle(),
    run(from: Where, to: Where, apply: () => void, how: How = PUSH): boolean {
      if (!document.startViewTransition || !calm()) return false;
      // A tab switch cuts, except back to the start page of the selected tab. From a page beside its list it cuts too, as
      // the Back of that page does; a page that only kept its focus slides back as a tap on its tab.
      if (how.tabSwitch) {
        if (besideList(from) || !isBackToTabStart(from, to)) return false;
        start("pop", () => rendered(apply));
        return true;
      }
      if (how.action === "REPLACE" || broughtBack(to, how)) return false;
      const photo = photoChange(from, to);
      if (photo) {
        const shared = sharedPhoto(photo);
        if (!shared) return false;
        start("photo", () => shared.update(() => rendered(apply)), shared.end);
        return true;
      }
      if (!isViewChange(from, to, how)) return false;
      const direction = routeDirection(from, to, how);
      // A tab is a place of its own, not a step in a stack: it shows at once, without a transition.
      if (direction === "tab") return false;
      start(direction, () => rendered(apply));
      return true;
    },
  };
}
