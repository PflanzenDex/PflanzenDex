import { parsePath, type To } from "react-router";

/**
 * The page that holds unsaved input (SG-FORM-06): which address still shows it, and its question. A link, system Back and a
 * shortcut are caught where they are used. A control that navigates by itself (a row, a switch, a menu entry), from 1024 px
 * also one of the list beside the page, goes through the router's history, so the question stands there.
 */
export type ShownPageGuard = {
  shows: (to: { pathname: string; search: string }) => boolean;
  /** Takes the step at once, or after the answer "Eingabe verwerfen"; it is not taken when the keeper stays. */
  leave: (step: () => void) => void;
};

let guard: ShownPageGuard | null = null;

/** Registers the page until the returned function is called. */
export function guardShownPage(next: ShownPageGuard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}

/**
 * A step that leaves the shown page and does more than navigate (a switch that remembers and says its choice): it waits for
 * the answer as a whole, so nothing of it happens when the keeper stays.
 */
export function leaveShownPage(step: () => void): void {
  if (guard) guard.leave(step);
  else step();
}

type Step = (to: To, state?: unknown) => void;

/** The router's history with the question in front of every step to an address that no longer shows the page. */
export function askBeforeLeaving<H extends { push: Step; replace: Step }>(history: H): H {
  const asking =
    (step: Step): Step =>
    (to, state) => {
      const path = typeof to === "string" ? parsePath(to) : to;
      const { pathname = window.location.pathname, search = "" } = path;
      if (guard && !guard.shows({ pathname, search })) guard.leave(() => step(to, state));
      else step(to, state);
    };
  history.push = asking(history.push);
  history.replace = asking(history.replace);
  return history;
}
