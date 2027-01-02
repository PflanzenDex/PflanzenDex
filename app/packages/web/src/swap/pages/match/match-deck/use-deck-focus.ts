import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { focusIt } from "@/shared/platform/routing/route-focus/view-start";
import type { DeckState } from "./deck-state";

/** The title of the view the deck shows: the heading of the end card, or the name of the current card (SC 2.4.3). */
const titleOf = (heading: RefObject<HTMLHeadingElement | null>) =>
  heading.current ?? document.getElementById("match-title");

/** The heading of the page the deck and its lists stand on. */
const pageTitle = () => document.getElementById("match-page-title");

/** The refusal the deck shows, a card or a banner (`REFUSAL`): it takes the focus from the button that caused it (P-10). */
const shownRefusal = () => document.querySelector<HTMLElement>('[role="alert"][tabindex="-1"]');

/**
 * Where the focus goes when the deck moves (SC 2.4.3, SG-BASE-01, US-TAU-02, US-TAU-06). Every answer and take-back goes to the
 * heading of the card in front or of the end card (`heading`), never to the page body. `undoRef` goes on the undo button of the
 * header: when the button leaves under the focus, the focus moves to the refusal if the undo was refused, else to that heading;
 * a focus that sits elsewhere stays there. On the page of the lists, removing the last row leaves nothing near it, so the focus
 * goes to the page title.
 */
export function useDeckFocus(
  s: Pick<DeckState, "pos" | "round" | "moved" | "entries">,
  answersOpen: boolean,
) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (s.moved) titleOf(heading)?.focus();
  }, [s.pos, s.round, s.moved]);
  const rows = useRef(s.entries.length);
  // A layout effect: it runs before the removed row's own fallback (`useFocusNear`), which would take the back button.
  useLayoutEffect(() => {
    const had = rows.current;
    rows.current = s.entries.length;
    const title = pageTitle();
    const lost = document.activeElement === document.body;
    if (answersOpen && had > 0 && s.entries.length === 0 && lost && title) focusIt(title);
  }, [s.entries.length, answersOpen]);
  // A ref with a cleanup: React runs it before the button leaves the page, so the focus is still on it and can be moved.
  const undoRef = useCallback((el: HTMLButtonElement | null) => {
    return () => {
      if (!el || document.activeElement !== el) return;
      const target = shownRefusal() ?? titleOf(heading) ?? pageTitle();
      if (target) focusIt(target);
    };
  }, []);
  return { heading, undoRef };
}
