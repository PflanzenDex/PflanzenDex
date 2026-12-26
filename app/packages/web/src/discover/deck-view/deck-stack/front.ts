import type { Suggestion } from "@pflanzendex/core";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import { BREAK_AFTER, type StackState } from "../../stack/stack-types";

/** The name of the summary card among the cards: no species is called so. */
const SUMMARY = "#summary";

export interface Flight {
  readonly key: string;
  readonly side: SwipeDirection;
}

/** What is on top of the stack. */
export interface Front {
  /** The species, or the name of the summary card. */
  readonly key: string;
  /** Absent: the summary card. */
  readonly card: Suggestion | undefined;
  /** The cards below, the next one first. */
  readonly rest: readonly Suggestion[];
  readonly flying: Flight | null;
}

/**
 * The card on top (US-ENT-12): the one that is flying while it is still in hand, else the summary card when it is due, else
 * the first card in hand. `null`: nothing is there to show.
 */
export function frontOf(state: StackState, flight: Flight | null): Front | null {
  const inHand = (key: string) => key === SUMMARY || state.held.some((c) => c.species === key);
  const flying = flight !== null && inHand(flight.key) ? flight : null;
  const due = flying === null ? state.seen >= BREAK_AFTER : flying.key === SUMMARY;
  if (due) return { key: SUMMARY, card: undefined, rest: state.held, flying };
  const card = state.held.find((c) => c.species === flying?.key) ?? state.held[0];
  if (card === undefined) return null;
  return { key: card.species, card, rest: state.held.filter((c) => c !== card), flying };
}
