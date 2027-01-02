import {
  MATCH_ANSWER_LATER,
  MATCH_ANSWER_NO,
  type MatchCard as Card,
  type MatchEntry,
} from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../swap.de.json";

const ui = texts(table);

/** The state of the deck (US-TAU-01/02/06): where the keeper is, the stored answers and what the last write said. */
export interface DeckState {
  readonly round: readonly Card[];
  readonly pos: number;
  /** The stored answers No and Later with the state of their offer (US-TAU-06); the lists are derived from it. */
  readonly entries: readonly MatchEntry[];
  readonly requested: number;
  /** Why the card before went without being asked for (US-TAU-03): the offer is gone, or a request existed already. */
  readonly notice: string | null;
  readonly error: string | null;
  /** How many writes were refused: it tells one refusal from the next, so a repeated one is a new alert (P-10, issue 3228). */
  readonly refusals: number;
  /** True once the keeper moved, so the focus follows to the new view (SC 2.4.3). */
  readonly moved: boolean;
}

export type DeckAction =
  | { type: "no"; card: Card; answeredOn: string }
  | { type: "later"; card: Card; answeredOn: string }
  /** `notice` is `null` when the Yes wrote the request (it can be taken back); else the reason it wrote nothing (US-TAU-03). */
  | { type: "yes"; offerId: string; notice: string | null }
  | { type: "gone"; notice: string }
  | { type: "refused"; error: string }
  /** The keeper passed the refusal card; nothing else changes (US-TAU-06). */
  | { type: "dismiss" }
  /** The request of a Yes is taken back: its card is the card in front again (US-TAU-02). */
  | { type: "undo"; card: Card }
  | { type: "reconsider"; offerId: string }
  | { type: "remove"; offerId: string }
  | { type: "again" };

/** The deck as the server gave it; `requested` is the count of my open requests on matching offers (US-TAU-02), so a reload keeps the summary right. */
export const initialDeck = (
  cards: readonly Card[],
  entries: readonly MatchEntry[] = [],
  requested = 0,
): DeckState => ({
  round: cards,
  pos: 0,
  entries,
  requested,
  notice: null,
  error: null,
  refusals: 0,
  moved: false,
});

/** The cards answered with "Später" that can be decided now. */
export const laterCards = (s: Pick<DeckState, "entries">): readonly Card[] =>
  s.entries.flatMap((e) => (e.answer === MATCH_ANSWER_LATER && e.card ? [e.card] : []));

/** Number of entries answered with the given answer. */
export const countOf = (s: Pick<DeckState, "entries">, answer: "no" | "later") =>
  s.entries.filter((e) => e.answer === answer).length;

/** Moves on to the next card, with a notice when the card before was not asked for; the error of an earlier try is gone. */
const next = (s: DeckState, notice: string | null): DeckState => ({
  ...s,
  pos: s.pos + 1,
  notice,
  error: null,
  moved: true,
});

const without = (entries: readonly MatchEntry[], offerId: string) =>
  entries.filter((e) => e.offerId !== offerId);

/** The entry a stored answer creates; a card that is shown is an open one (US-TAU-06). */
const entryOf = (card: Card, answer: "no" | "later", answeredOn: string): MatchEntry => ({
  offerId: card.offerId,
  answer,
  answeredOn,
  speciesLatin: card.speciesLatin,
  speciesGerman: card.speciesGerman,
  giverName: card.ownerName,
  state: "open",
  card,
});

const stored = (s: DeckState, card: Card, answer: "no" | "later", answeredOn: string) => [
  ...without(s.entries, card.offerId),
  entryOf(card, answer, answeredOn),
];

/**
 * The card of a taken-back Yes is the card in front again, also when further cards were answered since or the Later cards
 * started a new round; no request is open any more, so it is not counted (US-TAU-02).
 */
function undo(s: DeckState, card: Card): DeckState {
  const at = s.round.findIndex((c) => c.offerId === card.offerId);
  const pos = at >= 0 && at < s.pos ? s.pos - 1 : s.pos;
  const rest = s.round.filter((c) => c.offerId !== card.offerId);
  return {
    ...s,
    round: [...rest.slice(0, pos), card, ...rest.slice(pos)],
    pos,
    requested: s.requested - 1,
    entries: without(s.entries, card.offerId),
    notice: null,
    error: null,
    moved: true,
  };
}

/** The offer is a card again: it is put at the end of the deck, so the keeper sees it after the rest (US-TAU-06). */
function reconsider(s: DeckState, offerId: string): DeckState {
  const card = s.entries.find((e) => e.offerId === offerId)?.card;
  const rest = without(s.entries, offerId);
  if (!card) return { ...s, entries: rest, error: null };
  return {
    ...s,
    entries: rest,
    round: [...s.round, card],
    notice: null,
    error: null,
    moved: true,
  };
}

/** Pure transitions of the deck, so every rule is testable without the screen (P-02). */
export function deckReducer(s: DeckState, a: DeckAction): DeckState {
  switch (a.type) {
    case MATCH_ANSWER_NO:
      return next({ ...s, entries: stored(s, a.card, MATCH_ANSWER_NO, a.answeredOn) }, null);
    case MATCH_ANSWER_LATER:
      return next({ ...s, entries: stored(s, a.card, MATCH_ANSWER_LATER, a.answeredOn) }, null);
    case "yes":
      return next(
        {
          ...s,
          // Both outcomes leave an open request of mine on the offer, so both count (US-TAU-02).
          requested: s.requested + 1,
          entries: without(s.entries, a.offerId),
        },
        a.notice,
      );
    case "gone":
      return next(s, a.notice);
    case "refused":
      return { ...s, error: a.error, refusals: s.refusals + 1 };
    case "dismiss":
      return { ...s, error: null };
    case "undo":
      return undo(s, a.card);
    case "reconsider":
      return reconsider(s, a.offerId);
    case "remove":
      // A successful write: the reason of an earlier refusal is gone (issue 3228).
      return { ...s, entries: without(s.entries, a.offerId), error: null };
    case "again": {
      // The Later cards first, then the cards not yet decided (none at the end of the deck), each card once.
      const rest = s.round.slice(s.pos);
      const first = laterCards(s).filter((c) => !rest.some((r) => r.offerId === c.offerId));
      return {
        ...initialDeck([...first, ...rest], s.entries),
        requested: s.requested,
        moved: true,
      };
    }
  }
}

/** The name a card goes by: German name, else Latin, else "unknown" (P-08). */
export const cardTitle = (c: Card) =>
  c.speciesGerman ?? c.speciesLatin ?? ui("card.unknownSpecies");
