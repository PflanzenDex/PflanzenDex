import { useLayoutEffect, useRef } from "react";

/**
 * The focus follows the stack (SC 2.4.3, US-ENT-12): after the keeper acted, the heading of what comes to the top takes the
 * focus, so a screen reader hears the card. `view` names what is on top; `null` while nothing is. A first view takes no focus,
 * and a focus that stands elsewhere on the page stays there.
 */
export function useStackFocus(view: string | null) {
  const title = useRef<HTMLHeadingElement>(null);
  const wanted = useRef(false);
  const acted = useRef(false);
  // A layout effect: the focus moves in the same commit that removes the card or the button that had it, not a frame later.
  useLayoutEffect(() => {
    const heading = title.current;
    if (heading === null) return;
    const active = document.activeElement;
    const lost = active === null || active === document.body;
    // A card that left on its own, or came back after a refused write, takes the focus with it: never leave it on the body.
    if (!wanted.current && !(acted.current && lost)) return;
    wanted.current = false;
    // A title under a refusal card is inert: the refusal keeps the focus and gives it to this title once it is passed.
    if (heading.closest("[inert]")) return;
    if (lost || heading.closest("section")?.contains(active)) heading.focus();
  }, [view]);
  return {
    title,
    /** The keeper acted: the next view takes the focus. */
    follow: () => {
      wanted.current = true;
      acted.current = true;
    },
  };
}
