import type { NoSuggestions, Suggestion, ZoneFilter } from "@pflanzendex/core";
import type { ApiError } from "@/shared/data";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";

/** Cards in hand: the one on top and two below it (US-ENT-12, a starting value). */
export const STACK_SIZE = 3;
/** Decisions between two summary cards (US-ENT-12, a starting value). */
export const BREAK_AFTER = 10;

export type Verdict = "yes" | "no" | "later";

/** The side a card leaves by its decision (US-ENT-10): a card that comes back comes in from there. */
export const SIDE_OF = {
  yes: "right",
  no: "left",
  later: "up",
} as const satisfies Record<Verdict, SwipeDirection>;

/** A decision of the keeper: the card, what was said and the break it was counted in. */
export interface Entry {
  readonly seq: number;
  readonly card: Suggestion;
  readonly verdict: Verdict;
  readonly round: number;
}

export interface StackState {
  /** The cards in hand, front first. A held card never changes its place but for a refused write or "Rückgängig". */
  readonly held: readonly Suggestion[];
  /** Decisions whose write has not been answered yet, oldest first. */
  readonly pending: readonly Entry[];
  /** Decisions since the last summary card, and how many of them are "Wünschen". */
  readonly seen: number;
  readonly saved: number;
  readonly round: number;
  /** The decision "Rückgängig" takes back; null when the last one wrote nothing that can be taken back. */
  readonly taken: Entry | null;
  readonly zoneFilter: ZoneFilter | null;
  readonly empty: NoSuggestions | null;
  readonly reading: boolean;
  readonly answered: boolean;
  readonly loadError: ApiError | null;
  /** The text of the last refused write (P-10). */
  readonly error: string | null;
  /** How many writes were refused: it tells one refusal from the next, so a repeated one is a new alert (P-10, issue 3228). */
  readonly refusals: number;
  /** The card that just came back onto the top, and the side it left by. */
  readonly returned: { readonly species: string; readonly side: SwipeDirection } | null;
  /** The cards that a refused write brought back, with the order in which they were decided. */
  readonly back: ReadonlyMap<string, number>;
  /** Decisions the server has confirmed; a host can tell a new one from it. */
  readonly confirmed: number;
  /** The decisions whose write was refused, or whose "Rückgängig" was refused for good: their result line ends. */
  readonly voided: ReadonlySet<number>;
  /** The decision "Rückgängig" has just taken back. */
  readonly undoneSeq: number | null;
}

export const startState = (cards: readonly Suggestion[]): StackState => ({
  held: cards,
  pending: [],
  seen: 0,
  saved: 0,
  round: 0,
  taken: null,
  zoneFilter: null,
  empty: null,
  reading: false,
  answered: false,
  loadError: null,
  error: null,
  refusals: 0,
  returned: null,
  back: new Map(),
  confirmed: 0,
  voided: new Set(),
  undoneSeq: null,
});
