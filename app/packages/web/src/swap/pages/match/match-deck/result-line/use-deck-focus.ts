import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { DeckState } from "../deck-state";

/** The title of the view the deck shows: the heading of the end card, or the name of the current card (SC 2.4.3). */
const titleOf = (heading: RefObject<HTMLHeadingElement | null>) =>
  heading.current ?? document.getElementById("match-title");

/**
 * Where the focus goes when the deck moves (SC 2.4.3, SG-BASE-01, US-TAU-02, issue 3034). After a new request the badge
 * "Angefragt" of the result line takes it (`badge`: the ref to put on that badge; `toBadge()` marks the move that follows as the
 * one of a new request), so the keeper finds the result where the request was made. Every other move goes to the heading of the
 * next card or of the end card (`heading`), never to the page body. When the undo window ends under the focus, the badge goes
 * and the focus moves to that heading; a focus that sits elsewhere stays there.
 */
export function useDeckFocus(s: Pick<DeckState, "pos" | "round" | "moved">) {
  const heading = useRef<HTMLHeadingElement>(null);
  const badgeEl = useRef<HTMLSpanElement | null>(null);
  const toBadgeNext = useRef(false);
  useEffect(() => {
    if (!s.moved) return;
    const target = toBadgeNext.current ? badgeEl.current : null;
    toBadgeNext.current = false;
    (target ?? titleOf(heading))?.focus();
  }, [s.pos, s.round, s.moved]);
  // A ref with a cleanup: React runs it before the badge leaves the page, so the focus is still on it and can be moved.
  const badge = useCallback((el: HTMLSpanElement | null) => {
    badgeEl.current = el;
    return () => {
      if (badgeEl.current === el) badgeEl.current = null;
      if (el && document.activeElement === el) titleOf(heading)?.focus();
    };
  }, []);
  const toBadge = useCallback(() => {
    toBadgeNext.current = true;
  }, []);
  return { heading, badge, toBadge };
}
