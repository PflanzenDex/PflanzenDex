import { parsePath, type UNSAFE_NavigationContext } from "react-router";

/**
 * The page that holds unsaved input (SG-FORM-06): which address still shows it, and its question. A link and a shortcut are
 * caught where they are used, system Back is held by the router (`holdShownStep`). A control that navigates by itself (a
 * row, a switch, a menu entry), from 1024 px also one of the list beside the page, goes through the router's navigator,
 * which asks while such a page is there. Only lazy parts load this, so the first load stays without it (DS-08).
 */
export type ShownPageGuard = {
  shows: (to: { pathname: string; search: string }) => boolean;
  /** Takes the step at once, or after the answer "Eingabe verwerfen"; it is not taken when the keeper stays. */
  leave: (step: () => void) => void;
};

/** The router's navigator: its two ways to another address are the ones that ask. */
type Navigator = React.ContextType<typeof UNSAFE_NavigationContext>["navigator"];

let shown: ShownPageGuard | null = null;
const asking = new WeakSet<Navigator>();

/** Puts the question in front of the navigator, once: with no page registered every step is taken at once. */
function askThrough(navigator: Navigator) {
  if (asking.has(navigator)) return;
  asking.add(navigator);
  const ask =
    (step: Navigator["push"]): Navigator["push"] =>
    (to, state, options) => {
      const path = typeof to === "string" ? parsePath(to) : to;
      const { pathname = window.location.pathname, search = "" } = path;
      const go = () => step(to, state, options);
      if (shown && !shown.shows({ pathname, search })) shown.leave(go);
      else go();
    };
  navigator.push = ask(navigator.push);
  navigator.replace = ask(navigator.replace);
}

/** Registers the page until the returned function is called. */
export function guardShownPage(navigator: Navigator, page: ShownPageGuard): () => void {
  askThrough(navigator);
  shown = page;
  return () => {
    if (shown === page) shown = null;
  };
}

/**
 * The history of `TransitionRouter` asks `holds` for each change of the address before it shows it: true keeps the view on
 * screen. System Back and Forward need this way, not a `popstate` listener of the page: Chromium calls the listeners of
 * `window` in the order they were added, capture or not, so the router's runs first, React commits before the next one, and
 * the page's listener is gone before its turn (issue 3276).
 */
export type HeldHistory = { holds?: ((action: string) => boolean) | undefined };

/** Registers `holds` until the returned function is called. */
export function holdShownStep(navigator: object, holds: (action: string) => boolean): () => void {
  const history = navigator as HeldHistory;
  history.holds = holds;
  return () => {
    if (history.holds === holds) history.holds = undefined;
  };
}

/**
 * A step that leaves the shown page and does more than navigate (a switch that remembers and says its choice): it waits for
 * the answer as a whole, so nothing of it happens when the keeper stays.
 */
export function leaveShownPage(step: () => void): void {
  if (shown) shown.leave(step);
  else step();
}
