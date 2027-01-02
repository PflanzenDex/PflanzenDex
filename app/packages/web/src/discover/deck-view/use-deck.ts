import { useState } from "react";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { useOnlineOnly } from "@/shared/ui/button.online-only";
import { germanNameOf } from "@/shared/species-name/species-name";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../discover.de.json";
import { SIDE_OF, type Entry, type StackState, type Verdict } from "../stack/stack-types";
import type { StackStore } from "../stack/stack-store";
import { useStackFocus } from "./deck-stack/use-stack-focus";
import { frontOf, type Flight, type Front } from "./deck-stack/front";

const t = texts(table);

/** A flight decides: a vertical drag is Later in either direction. */
const DECISION: Record<SwipeDirection, Verdict> = {
  left: "no",
  right: "yes",
  up: "later",
  down: "later",
};

/** What a screen reader hears after a decision, as nothing is shown for it (US-ENT-01, US-QS-10). */
const RESULT_KEY = {
  no: "deck.result.no",
  later: "deck.result.later",
  yes: "deck.result.yes",
} as const;

function resultOf({ card, verdict }: Entry): string {
  const name = germanNameOf(card.species, card.germanName) ?? card.species;
  return t(RESULT_KEY[verdict], { name });
}

/** The side a card that has just come back comes in from; a view that opens does not replay it. */
function useReturned(state: StackState, front: Front | null): SwipeDirection | null {
  const [atMount] = useState(state.returned);
  const { returned } = state;
  if (returned === null || returned === atMount) return null;
  return returned.species === front?.key ? returned.side : null;
}

/**
 * What the keeper does with the stack (US-ENT-12): a button, a key or a swipe lets the top card fly; at the end of the flight
 * it is decided and the next one is in front at once, the write follows. A second act during a flight is ignored. A decision
 * writes, so it needs the network. A screen reader hears its result.
 */
export function useDeck(store: StackStore, state: StackState) {
  const [flight, setFlight] = useState<Flight | null>(null);
  const front = frontOf(state, flight);
  const announce = useAnnounce()?.announce;
  const onlineOnly = useOnlineOnly(announce);
  // The empty state shows only once no write is on its way (`statusOf`): named before, its heading would not take the focus.
  const emptyShown = state.empty !== null && state.pending.length === 0;
  const focus = useStackFocus(front?.key ?? (emptyShown ? "#empty" : null));
  const fly = (side: SwipeDirection) => {
    if (front === null || front.flying !== null) return;
    onlineOnly(() => setFlight({ key: front.key, side }));
  };
  const exited = (side: SwipeDirection) => {
    setFlight(null);
    focus.follow();
    if (front === null) return;
    const entry = store.decide(front.card.species, DECISION[side]);
    if (entry) announce?.(resultOf(entry));
  };
  return {
    front,
    enterFrom: useReturned(state, front),
    title: focus.title,
    fly,
    /** A button flies the card the way its swipe would, so both give the same result (US-ENT-01). */
    decide: (verdict: Verdict) => fly(SIDE_OF[verdict]),
    exited,
  };
}
