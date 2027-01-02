import type { Suggestion, SuggestionPage } from "@pflanzendex/core";
import type { ApiError } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { SIDE_OF, STACK_SIZE, type Entry, type StackState, type Verdict } from "./stack-types";

const otherCards = (cards: readonly Suggestion[], species: string) =>
  cards.filter((c) => c.species !== species);

const withoutEntry = (entries: readonly Entry[], entry: Entry) =>
  entries.filter((e) => e.seq !== entry.seq);

/**
 * The keeper decides a held card: it leaves at once (US-ENT-12). `null` when the card is not held any more, so a second
 * tap decides nothing.
 */
export function decided(
  s: StackState,
  species: string,
  verdict: Verdict,
  seq: number,
): { state: StackState; entry: Entry } | null {
  const card = s.held.find((c) => c.species === species);
  if (card === undefined) return null;
  const entry: Entry = { seq, card, verdict };
  const back = new Map(s.back);
  back.delete(species);
  const state: StackState = {
    ...s,
    held: otherCards(s.held, species),
    pending: [...s.pending, entry],
    error: null,
    returned: null,
    back,
  };
  return { entry, state };
}

/** The server confirmed a decision. */
export const written = (s: StackState, entry: Entry): StackState => ({
  ...s,
  pending: withoutEntry(s.pending, entry),
  confirmed: s.confirmed + 1,
});

/** The card comes back to the top, behind the cards that came back before and were decided before it. */
function comeBack(s: StackState, entry: Entry): StackState {
  const species = entry.card.species;
  const rest = otherCards(s.held, species);
  const before = rest.findIndex((c) => (s.back.get(c.species) ?? Infinity) > entry.seq);
  const at = before < 0 ? rest.length : before;
  return {
    ...s,
    held: [...rest.slice(0, at), entry.card, ...rest.slice(at)],
    back: new Map(s.back).set(species, entry.seq),
    returned: { species, side: SIDE_OF[entry.verdict] },
  };
}

/**
 * A write was refused or got no answer (P-10): the card comes back with the text of the error. A card that is not suggested
 * any more stays away, and the text says why. The refusals are counted, so that the same text twice is two refusals.
 */
export function refused(s: StackState, entry: Entry, error: ApiError): StackState {
  const next: StackState = {
    ...s,
    pending: withoutEntry(s.pending, entry),
    error: refusalText(error),
    refusals: s.refusals + 1,
  };
  return error.code === "discover.not_suggested" ? next : comeBack(next, entry);
}

/** A read answered: the cards in hand stay as they are, new ones only join at the bottom (US-ENT-12). */
export function filled(s: StackState, page: SuggestionPage): StackState {
  const known = new Set([...s.held, ...s.pending.map((e) => e.card)].map((c) => c.species));
  const held = [...s.held];
  for (const card of page.suggestions)
    if (held.length < STACK_SIZE && !known.has(card.species)) held.push(card);
  return {
    ...s,
    held,
    reading: false,
    answered: true,
    loadError: null,
    zoneFilter: page.zoneFilter,
    empty: page.empty,
  };
}

/** A decision made in another stack of the account takes its card out of this one. */
export const forgotten = (s: StackState, species: string): StackState =>
  s.held.some((c) => c.species === species) ? { ...s, held: otherCards(s.held, species) } : s;

/** The cards to keep on the device: those whose decision is still open first, then the cards in hand. */
export function keptCards(s: StackState): readonly Suggestion[] {
  const cards = [...s.pending.map((e) => e.card), ...s.held];
  return cards.filter((c, i) => cards.findIndex((o) => o.species === c.species) === i);
}
