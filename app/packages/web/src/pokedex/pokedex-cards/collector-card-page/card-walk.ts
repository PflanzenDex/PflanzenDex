import { useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import type { CollectorCard as Card } from "@pflanzendex/core";
import { useSay } from "@/shared/platform/announcer/use-say";
import { pushedPageAddress } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { focusOnBack } from "@/shared/platform/routing/route-focus/view-start";
import { texts } from "@/shared/lib/text-rules/texts";
import { cardName } from "../collector-card/card-name";
import { cardTileId, rememberCard } from "../collector-cards/card-place";
import table from "./collector-card-page.de.json";

const t = texts(table);

/** Tells the grid which card was open last, and sends the focus of a Back to its tile (US-QS-32). */
function useReturnPlace(species: string | undefined) {
  const { key } = useLocation();
  useEffect(() => {
    if (species === undefined) return;
    rememberCard(species);
    focusOnBack(key, cardTileId(species));
  }, [key, species]);
}

/** A new card starts at its top: the pane scrolls in its own box, a page of its own with the window. */
function toTop(box: HTMLElement | null, embedded: boolean) {
  const pane = embedded ? box?.closest<HTMLElement>("[data-pane-body]") : null;
  if (pane) pane.scrollTop = 0;
  else if (!embedded) window.scrollTo({ top: 0, behavior: "instant" });
}

/**
 * The card of the address with the ones before and after it in catalog order (US-QS-32, issue 1855). A step **replaces** the
 * entry of the card, so one Back returns to the grid, keeps the focus on the control that stepped and says which card shows.
 */
export function useCardWalk(cards: readonly Card[], species: string | null, embedded: boolean) {
  const index = cards.findIndex((c) => c.species === species);
  const card: Card | undefined = cards[index];
  const previous = card ? cards[index - 1] : undefined;
  const next = card ? cards[index + 1] : undefined;
  const navigate = useNavigate();
  const { search, state } = useLocation();
  const say = useSay();
  const box = useRef<HTMLDivElement>(null);
  useReturnPlace(card?.species);
  const step = useCallback(
    (to: Card) => {
      toTop(box.current, embedded);
      void navigate(`${pushedPageAddress("collection", "card", to.species)}${search}`, {
        replace: true,
        state: { ...(state as Record<string, unknown> | null), keepFocus: true },
      });
      say(t("shown", { number: to.number, name: cardName(to) }));
    },
    [navigate, search, state, say, embedded],
  );
  return { card, previous, next, step, box };
}
