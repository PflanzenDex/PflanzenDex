import { useLocation, useNavigate, type NavigateFunction } from "react-router";
import { PATHS } from "@/shared/patterns/navigation/navigation/paths";
import { keptFocus } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import { quietFrom } from "@/shared/platform/routing/route-focus/quiet-steps";

/**
 * The history of the app keeps one rule (SG-NAV-05, US-QS-32): "Heute" is the first entry, and the start page of every other
 * tab lies directly above it, so system Back at that page goes to "Heute" and one more Back leaves the app. A tab that is
 * chosen from the bar, the rail, the side navigation or the brand link therefore never piles up entries on top of the page
 * that was open: it takes the place above "Heute" (`planTabSwitch`).
 */
const HOME = PATHS.today;

/**
 * The history state of an entry that lies directly above "Heute" (the first entry): a tab was chosen from there. It lets the
 * next switch replace the entry without rebuilding the stack. An entry without it is rebuilt, which is always right.
 */
export const ABOVE_HOME = "aboveHome";

/** How long a rebuild waits for the browser to walk back to the first entry, before the tab is pushed as a plain link (starting value, assumption). */
export const REBUILD_WAIT_MS = 600;

/** What a switch of the tab does to the history: a step on top of "Heute", the place of the entry above it, one step back to "Heute", or the stack built again. */
export type TabStep = "push" | "replace" | "back" | "rebuild";

type Here = {
  /** The position of the entry in the history of the page load (`history.state.idx`); `undefined` where there is no browser history (a test router). */
  idx: number | undefined;
  pathname: string;
  state: unknown;
};

const isAboveHome = (state: unknown): boolean =>
  (state as Record<string, unknown> | null)?.[ABOVE_HOME] === true;

/** The step for a switch from `here` to the tab at `to` (a path without its search). */
export function planTabSwitch(here: Here, to: string): TabStep {
  if (here.idx === undefined) return "push";
  const home = to === HOME;
  if (here.idx === 0 && here.pathname === HOME) return home ? "replace" : "push";
  if (here.idx === 1 && isAboveHome(here.state)) return home ? "back" : "replace";
  return "rebuild";
}

/**
 * The history state of the entry that a change of mode puts in the place of the shown one (SG-NAV-05): the focus stays on the
 * switch, and the tab keeps its own entry above "Heute". The flags of the step that showed the entry do not stay.
 */
export const modeChangeState = (state: unknown) => ({
  ...keptFocus(state),
  ...(isAboveHome(state) ? { [ABOVE_HOME]: true } : {}),
});

/** The path of an address, without its search and hash. */
const pathOf = (address: string): string => address.split(/[?#]/, 1)[0] ?? address;

const historyIdx = (): number | undefined => {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === "number" ? idx : undefined;
};

/** Whether a click is the plain one that follows a link: the primary button without a modifier. A modified click (a new tab) is left to the link. */
export const isPlainClick = (event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * The path of the tab a walk back is on its way to, else `null`: a second tap while the browser walks would start another
 * walk, and the entries it passes are no place of anyone (`ScrollMemory`).
 */
let walking: string | null = null;
export const walkingTo = (): string | null => walking;

/**
 * A switch of the tab can take several steps of the history: the walk back to "Heute", the tab on top of it and the pages it
 * brings back. The keeper sees one change, so the router draws none of these steps while the switch is open, and shows the
 * last one when it is over (SG-NAV-03, SG-MOTION-09, issue 3425).
 */
let switching = false;
let over: (() => void) | null = null;
export const isSwitching = (): boolean => switching;

/** The router asks to be told when a switch is over, until it calls the returned function. */
export function onSwitchOver(listener: () => void): () => void {
  over = listener;
  return () => {
    if (over === listener) over = null;
  };
}

/** Takes the last steps of a switch and ends it. A step that throws still ends it, so the screen is never held for good. */
function finishSwitch(steps: () => void): void {
  switching = true;
  try {
    steps();
  } finally {
    switching = false;
    over?.();
  }
}

/** The tab to build on top of "Heute": the address of its start page, the state of its entry and a step on top of it. */
type Target = {
  to: string;
  state: Record<string, unknown> | undefined;
  then: (() => void) | undefined;
};

/**
 * Builds the stack again: back to the first entry, "Heute" in its place when it is something else (a direct link), then the
 * tab on top. The walk back is one `go(-idx)` and ends in a `popstate`; where none comes, the tab is pushed as a plain link,
 * so a tap is never lost. `then` runs once the tab's entry is there.
 */
function rebuild(navigate: NavigateFunction, idx: number, { to, state, then }: Target): void {
  if (walking !== null) return;
  const home = pathOf(to) === HOME;
  const open = () => {
    void navigate(to, { state });
    then?.();
  };
  const arrive = () =>
    finishSwitch(() => {
      if (window.location.pathname !== HOME) void navigate(HOME, { replace: true });
      if (home) then?.();
      else open();
    });
  if (idx === 0) return arrive();
  walking = pathOf(to);
  switching = true;
  const done = (popped: boolean) => {
    window.removeEventListener("popstate", onPop);
    window.clearTimeout(timer);
    walking = null;
    if (popped) return arrive();
    finishSwitch(open);
  };
  const onPop = () => done(true);
  const timer = window.setTimeout(() => done(false), REBUILD_WAIT_MS);
  window.addEventListener("popstate", onPop);
  void navigate(-idx);
}

/**
 * The switch of a tab (SG-NAV-05, SG-NAV-03): `to` is the address of the tab's start page, `extra` the history state it carries
 * (`keepFocus`), `then` a step on top of it (the page a tab brings back), run once the start page's entry is there. The step
 * comes from `planTabSwitch`; the entry that a tab owns above "Heute" holds `ABOVE_HOME`. However many steps it takes, the
 * screen changes once (`isSwitching`).
 */
export function useTabSwitch(): (
  to: string,
  extra?: Record<string, unknown>,
  then?: () => void,
) => void {
  const navigate = useNavigate();
  const { pathname, state, key } = useLocation();
  return (to, extra = {}, then) => {
    const idx = historyIdx();
    const home = pathOf(to) === HOME;
    const step = planTabSwitch({ idx, pathname, state }, pathOf(to));
    const own = idx === undefined || home ? extra : { ...extra, [ABOVE_HOME]: true };
    const carried = Object.keys(own).length > 0 ? own : undefined;
    // "Heute" keeps the entry it was opened with, which cannot take `keepFocus`: the step from this page is listed as quiet
    // instead, so the focus stays on the tab there too (SG-NAV-03).
    if (home && step === "rebuild" && extra["keepFocus"] === true) quietFrom(key);
    // "back" is a walk of one entry: it is waited for like the rebuild.
    if (step === "back" || step === "rebuild")
      return rebuild(navigate, idx ?? 0, { to, state: carried, then });
    finishSwitch(() => {
      void navigate(to, { state: carried, replace: step === "replace" });
      then?.();
    });
  };
}
