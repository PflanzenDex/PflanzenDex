import type { Suggestion } from "@pflanzendex/core";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import type { StackState } from "../../stack/stack-types";

export interface Flight {
  readonly key: string;
  readonly side: SwipeDirection;
}

/** What is on top of the stack. */
export interface Front {
  /** The species. */
  readonly key: string;
  readonly card: Suggestion;
  /** The cards below, the next one first. */
  readonly rest: readonly Suggestion[];
  readonly flying: Flight | null;
}

/**
 * The card on top (US-ENT-12): the one that is flying while it is still in hand, else the first card in hand. `null`:
 * nothing is there to show.
 */
export function frontOf(state: StackState, flight: Flight | null): Front | null {
  const inHand = (key: string) => state.held.some((c) => c.species === key);
  const flying = flight !== null && inHand(flight.key) ? flight : null;
  const card = state.held.find((c) => c.species === flying?.key) ?? state.held[0];
  if (card === undefined) return null;
  return { key: card.species, card, rest: state.held.filter((c) => c !== card), flying };
}
