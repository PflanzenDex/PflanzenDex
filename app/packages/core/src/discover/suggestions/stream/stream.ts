// The continuous stack of Discover (US-ENT-12): one order per account and local day, cut into the blocks of ten of the
// deck mode (US-ENT-06), read by cursor. The order leaves out the wishes that joined the day (today's Discover decisions
// and the plant wishes created today) and counts a species caught today as missing, so the preferences and the order do
// not move during the day; the cards are read live, so a species that changed today is skipped where it stands and undo
// brings it back there. The stream walks the order twice (Später comes back once), then it ends.
import { localToday } from "../../../kernel";
import type { CollectorCard } from "../../../pokedex";
import { REPLENISH_BUFFER, wishNameKey, type ZoneStock } from "../../../wishlist";
import { explorationPlan, type ExplorationPick } from "../../exploration";
import { withAttributes } from "../../attributes";
import { EMPTY_CATALOG, NOTHING_LEFT, STREAM_END, exploringDeckOf } from "../deck";
import { candidatesFor, candidatesOf } from "../suggestions";
import { EXPLORATION_PER_DECK, type NoSuggestions, type Suggestion } from "../types";
import { emptyOf, zoneFilterOf } from "../zone-filter";
import { encodeCursor } from "./cursor";
import type { StreamCursor, StreamDependencies, StreamOptions, SuggestionPage } from "./types";

/** The order is walked this many times: the first round, then the second one for the cards kept for later (US-ENT-12). */
const ROUNDS = 2;

/** The blocks of every deck of the day, one after another, until no deck has a card (US-ENT-06). */
function orderOf(
  order: readonly Suggestion[],
  plan: readonly (readonly ExplorationPick[])[],
): Suggestion[] {
  const out: Suggestion[] = [];
  for (let deck = 1; ; deck++) {
    const block = exploringDeckOf(order, plan, deck).suggestions;
    if (block.length === 0 && deck > plan.length) return out;
    out.push(...block);
  }
}

/** The card of an exploration entry keeps its plan reason first, as in the deck mode (US-ENT-06). */
function cardOf(entry: Suggestion, live: Suggestion): Suggestion {
  if (!entry.exploration) return live;
  return {
    ...live,
    exploration: true,
    reasons: [...entry.reasons.slice(0, 1), ...live.reasons.slice(-1)],
  };
}

/**
 * The card at `position` of the stream: the order twice, so positions run from 0 to twice its length. `null` when the
 * species is no longer a candidate (decided, bought, wished or caught): the position is skipped and keeps its place.
 */
function cardAt(
  entries: readonly Suggestion[],
  live: ReadonlyMap<string, Suggestion>,
  position: number,
): Suggestion | null {
  const entry = entries[position % entries.length];
  const card = entry ? live.get(entry.species) : undefined;
  return entry && card ? cardOf(entry, card) : null;
}

/** The cards from `start` on, skipping the positions without a card, until `limit` cards or the end of the stream. */
function pageOf(
  entries: readonly Suggestion[],
  live: ReadonlyMap<string, Suggestion>,
  start: number,
  limit: number,
): { cards: Suggestion[]; next: number } {
  const total = ROUNDS * entries.length;
  const cards: Suggestion[] = [];
  let next = start;
  while (next < total && cards.length < limit) {
    const card = cardAt(entries, live, next);
    if (card) cards.push(card);
    next += 1;
  }
  return { cards, next };
}

/** Whether a card is left at or after `from`; without one the page is the last one and has no next cursor. */
function hasMore(
  entries: readonly Suggestion[],
  live: ReadonlyMap<string, Suggestion>,
  from: number,
): boolean {
  for (let p = from; p < ROUNDS * entries.length; p++) if (cardAt(entries, live, p)) return true;
  return false;
}

/** The position to start at: the cursor's one for today's day and zone, otherwise the beginning of today's order. */
function startOf(cursor: StreamCursor | null, today: string, zone: number | undefined): number {
  return cursor !== null && cursor.day === today && cursor.zone === (zone ?? null)
    ? cursor.position
    : 0;
}

/**
 * Why the page is empty (P-09). With candidates left the stream is over: `stream_end`. Without one the catalog, the zone
 * or the decisions say why (US-ENT-07).
 */
function emptyPageOf(
  zone: number | undefined,
  live: readonly Suggestion[],
  catalog: { readonly cards: readonly CollectorCard[]; readonly stock: readonly ZoneStock[] },
): NoSuggestions | null {
  if (live.length > 0) return STREAM_END;
  return emptyOf(zone, live, NOTHING_LEFT, catalog);
}

/** A species caught today counts as missing in the order of the day, so catching it does not move the cards (US-ENT-12). */
function missingToday(today: string): (card: CollectorCard) => CollectorCard {
  return (card) =>
    card.state === "caught" && card.caughtDate?.date === today
      ? { ...card, state: "missing" }
      : card;
}

async function bufferOf(deps: StreamDependencies, userId: string): Promise<number> {
  return (await deps.stock?.buffer?.(userId)) ?? REPLENISH_BUFFER;
}

/**
 * The stream of the account (US-ENT-12): the page after `options.cursor` with up to `options.limit` cards (P-04).
 * Ownership and wishes are read live; the first 10 cards of a day equal the first deck of the deck mode, because the
 * day has no decision yet to leave out.
 */
export async function suggestionStream(
  deps: StreamDependencies,
  userId: string,
  timeZone: string,
  options: StreamOptions,
): Promise<SuggestionPage> {
  const { zone, limit, cursor } = options;
  const account = await candidatesFor(deps, userId, timeZone);
  if (account.catalogEmpty) {
    return { suggestions: [], empty: EMPTY_CATALOG, zoneFilter: null, nextCursor: null };
  }
  const today = localToday((deps.clock ?? (() => new Date()))(), timeZone);
  const added = new Set((await deps.decisions.addedOn(userId, today, timeZone)).map(wishNameKey));
  const undecided = (name: string) => !added.has(wishNameKey(name));
  const inZone = (c: Suggestion) => zone === undefined || c.lightZone === zone;
  const names = account.names.filter(undecided);
  const decisions = { yes: account.yes.filter(undecided), no: account.no.filter(undecided) };
  const cards = account.cards.map(missingToday(today));
  const order = candidatesOf(cards, names, account.stock, decisions).filter(inZone);
  const plan = explorationPlan(cards, names, `${userId}|${today}`, EXPLORATION_PER_DECK).map(
    (picks) => picks.filter((p) => zone === undefined || p.card.lightZone === zone),
  );
  const entries = orderOf(order, plan);
  const live = account.candidates.filter(inZone);
  const liveBySpecies = new Map(live.map((c) => [c.species, c]));
  const page = pageOf(entries, liveBySpecies, startOf(cursor, today, zone), limit);
  return {
    suggestions: await withAttributes(page.cards, deps.attributes),
    empty: page.cards.length > 0 ? null : emptyPageOf(zone, live, account),
    zoneFilter:
      zone === undefined
        ? null
        : zoneFilterOf(zone, live.length, await bufferOf(deps, userId), account.stock),
    nextCursor: hasMore(entries, liveBySpecies, page.next)
      ? encodeCursor({ day: today, zone: zone ?? null, position: page.next })
      : null,
  };
}
