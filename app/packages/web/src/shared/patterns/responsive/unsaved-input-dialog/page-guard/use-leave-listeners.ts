import * as React from "react";
import { UNSAFE_NavigationContext as NavigationContext } from "react-router";
import { PLANT_SUBPAGE_PARAM } from "@/shared/patterns/navigation/navigation/navigation";
import { guardShownPage, holdShownStep } from "@/shared/platform/routing/leave-gate/leave-gate";
import { isPlainClick } from "@/shared/platform/routing/tab-stack/tab-stack";
import { useShortcutGuard } from "./use-shortcut-guard";

/** The position of a history entry, as the router numbers it; `null` for an entry it did not write. */
export function historyIndex(state: unknown): number | null {
  const idx = (state as { idx?: unknown } | null)?.idx;
  return typeof idx === "number" ? idx : null;
}

/** The guarded page as the history holds it. */
type Page = { index: number; pathname: string; name: string | null };

const pageName = (search = window.location.search) =>
  new URLSearchParams(search).get(PLANT_SUBPAGE_PARAM);

/**
 * Whether the address `to` still shows the page: a sheet above it, or anything else in the search, does not leave it, so the
 * form stays with its input and no step to such an address asks.
 */
const shows = (
  page: Pick<Page, "pathname" | "name">,
  to: { pathname: string; search: string } = window.location,
) => to.pathname === page.pathname && pageName(to.search) === page.name;

/** The link of a click that would leave the page in this tab, or `null`. */
function leavingLink(target: EventTarget | null): HTMLAnchorElement | null {
  const link = target instanceof Element ? target.closest<HTMLAnchorElement>("a[href]") : null;
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download"))
    return null;
  const here = { pathname: window.location.pathname, name: pageName() };
  return link.origin === window.location.origin && shows(here, link) ? null : link;
}

/**
 * System Back (and Forward) off the page with changed input: the browser has moved already, so the router does not show that
 * entry (`holdShownStep`), the step is taken back, the question comes up on the page, and a discard takes the step again.
 */
function useStepGuard(dirty: React.RefObject<boolean>, ask: (next: () => void) => void) {
  const { navigator } = React.useContext(NavigationContext);
  const page = React.useRef<Page | null>(null);
  const returning = React.useRef<number | null>(null);
  React.useLayoutEffect(() => {
    const index = historyIndex(window.history.state);
    if (returning.current === null && index !== null)
      page.current = { index, pathname: window.location.pathname, name: pageName() };
  });
  React.useEffect(
    () =>
      holdShownStep(navigator, (action) => {
        const at = page.current;
        const landed = historyIndex(window.history.state);
        if (!at || landed === null) return false;
        const delta = returning.current;
        if (action === "POP" && delta !== null && landed === at.index) {
          returning.current = null;
          ask(() => window.history.go(delta));
          return true;
        }
        // A step that keeps the page shown (a push or a replace of the app's own, a Back that closes a sheet above it) moves
        // its entry at once: the next Back can come before React has drawn it, as after a direct link (issue 3276).
        if (shows(at)) {
          if (delta === null) at.index = landed;
          return false;
        }
        // A push or a replace that leaves is asked for by `useControlGuard`.
        if (action !== "POP" || !dirty.current) return false;
        returning.current = landed - at.index;
        window.history.go(at.index - landed);
        return true;
      }),
    [navigator, dirty, ask],
  );
}

/** A tap on a link, a tab of the bar included, with changed input: it asks first, and a discard follows the link. */
function useLinkGuard(dirty: React.RefObject<boolean>, ask: (next: () => void) => void) {
  React.useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!dirty.current || event.defaultPrevented || !isPlainClick(event)) return;
      const link = leavingLink(event.target);
      if (!link) return;
      event.preventDefault();
      event.stopPropagation();
      ask(() => link.click());
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, [dirty, ask]);
}

/**
 * A control that navigates by itself with changed input, one of the list beside the page too: the router's navigator asks
 * (`guardShownPage`), and a discard takes its step.
 */
function useControlGuard(dirty: React.RefObject<boolean>, ask: (next: () => void) => void) {
  const { navigator } = React.useContext(NavigationContext);
  React.useEffect(
    () =>
      guardShownPage(navigator, {
        shows: (to) => shows({ pathname: window.location.pathname, name: pageName() }, to),
        leave: (step) => (dirty.current ? ask(step) : step()),
      }),
    [navigator, dirty, ask],
  );
}

/** The ways out of a page that it does not offer itself: system Back, a link, another control and a keyboard shortcut. */
export function useLeaveListeners(
  dirty: React.RefObject<boolean>,
  ask: (next: () => void) => void,
) {
  useStepGuard(dirty, ask);
  useLinkGuard(dirty, ask);
  useControlGuard(dirty, ask);
  useShortcutGuard(dirty, ask);
}
