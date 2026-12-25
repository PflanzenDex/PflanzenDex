import { MATCH_ANSWER_LATER, type Suggestion, type SuggestionPage } from "@pflanzendex/core";
import type { ApiError } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { SIDE_OF, STACK_SIZE, type Entry, type StackState, type Verdict } from "./stack-types";

const otherCards = (cards: readonly Suggestion[], species: string) =>
  cards.filter((c) => c.species !== species);

const withoutEntry = (entries: readonly Entry[], entry: Entry) =>
  entries.filter((e) => e.seq !== entry.seq);

/** How much of a decision the counts since the last break still hold: the break it was counted in may have passed. */
function counted(s: StackState, entry: Entry): { seen: number; saved: number } {
  const same = entry.round === s.round;
  return { seen: same ? 1 : 0, saved: same && entry.verdict === "yes" ? 1 : 0 };
}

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
  const entry: Entry = { seq, card, verdict, round: s.round };
  const back = new Map(s.back);
  back.delete(species);
  const state: StackState = {
    ...s,
    held: otherCards(s.held, species),
    pending: [...s.pending, entry],
    seen: s.seen + 1,
    saved: s.saved + (verdict === "yes" ? 1 : 0),
    taken: verdict === MATCH_ANSWER_LATER ? null : entry,
    error: null,
    returned: null,
    back,
  };
  return { entry, state };
}

/** The server confirmed a decision. `saved` false: it wrote nothing, so there is nothing to take back or to count. */
export function written(s: StackState, entry: Entry, saved: boolean): StackState {
  const next = {
    ...s,
    pending: withoutEntry(s.pending, entry),
    confirmed: s.confirmed + 1,
  };
  if (saved) return next;
  return {
    ...next,
    taken: s.taken?.seq === entry.seq ? null : s.taken,
    saved: s.saved - counted(s, entry).saved,
  };
}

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

/** The refusal of a write (P-10), counted, so that the same text twice is two refusals. */
const withRefusal = (s: StackState, error: ApiError) => ({
  error: refusalText(error),
  refusals: s.refusals + 1,
});

/** The refusals of "Rückgängig" that are final: the decision cannot be taken back any more (US-ENT-04, issue 3248). */
const UNDO_CLOSED: ReadonlySet<string> = new Set([
  "discover.undo_not_last",
  "discover.undo_changed",
  "discover.not_a_decision",
]);

/**
 * "Rückgängig" was refused or got no answer (P-10). A final refusal ends the result line with it, so nothing offers it
 * again; after another failure (offline, server not reachable) the line stays for another try.
 */
export function undoRefused(s: StackState, entry: Entry, error: ApiError): StackState {
  const next = { ...s, ...withRefusal(s, error) };
  if (!UNDO_CLOSED.has(error.code)) return next;
  return {
    ...next,
    taken: s.taken?.seq === entry.seq ? null : s.taken,
    voided: new Set([...s.voided, entry.seq]),
  };
}

/**
 * A write was refused or got no answer (P-10): the decision is taken out of the counts and the card comes back with the
 * text of the error. A card that is not suggested any more stays away, and the text says why.
 */
export function refused(s: StackState, entry: Entry, error: ApiError): StackState {
  const less = counted(s, entry);
  const next: StackState = {
    ...s,
    pending: withoutEntry(s.pending, entry),
    seen: s.seen - less.seen,
    saved: s.saved - less.saved,
    taken: s.taken?.seq === entry.seq ? null : s.taken,
    voided: new Set([...s.voided, entry.seq]),
    ...withRefusal(s, error),
  };
  return error.code === "discover.not_suggested" ? next : comeBack(next, entry);
}

/** "Rückgängig" was confirmed: the card is on top again (US-ENT-04). */
export function undone(s: StackState, entry: Entry): StackState {
  const species = entry.card.species;
  const less = counted(s, entry);
  return {
    ...s,
    held: [entry.card, ...otherCards(s.held, species)],
    seen: s.seen - less.seen,
    saved: s.saved - less.saved,
    taken: s.taken?.seq === entry.seq ? null : s.taken,
    undoneSeq: entry.seq,
    error: null,
    returned: { species, side: SIDE_OF[entry.verdict] },
  };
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

/** The keeper passes the summary card: the count starts again (US-ENT-12). Nothing is written. */
export const passed = (s: StackState): StackState => ({
  ...s,
  seen: 0,
  saved: 0,
  round: s.round + 1,
  returned: null,
});

/** A decision made in another stack of the account takes its card out of this one. */
export const forgotten = (s: StackState, species: string): StackState =>
  s.held.some((c) => c.species === species) ? { ...s, held: otherCards(s.held, species) } : s;

/** The cards to keep on the device: those whose decision is still open first, then the cards in hand. */
export function keptCards(s: StackState): readonly Suggestion[] {
  const cards = [...s.pending.map((e) => e.card), ...s.held];
  return cards.filter((c, i) => cards.findIndex((o) => o.species === c.species) === i);
}
