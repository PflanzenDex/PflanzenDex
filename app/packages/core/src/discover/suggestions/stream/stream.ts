// The stack of Discover (US-ENT-12, part 2): each page draws its cards from the learning mix of the account. The choices
// count from the next page on, the held cards are never drawn again, and the same account data, hold and limit give the
// same cards (FR-ENT-05). Reads are live (P-04); no clock and no stored order.
import type { CollectorCard } from "../../../pokedex";
import { REPLENISH_BUFFER, wishNameKey } from "../../../wishlist";
import { withAttributes } from "../../attributes";
import { EMPTY_CATALOG, NOTHING_LEFT } from "../deck";
import { accountOf } from "../suggestions";
import { emptyOf, zoneFilterOf } from "../zone-filter";
import { entriesOf, genusSizesOf } from "./draw";
import { DAMPING_WINDOW, mixOf, type Mix } from "./mix";
import { drawPage } from "./page";
import { suggestionFor } from "./reasons";
import type { Postponement } from "../../postponement";
import type { StreamDependencies, StreamOptions, SuggestionPage } from "./types";

/** The state the draw seeds from: the account, its decisions, its postponements and its recent decisions (US-ENT-12). */
function stateOf(
  userId: string,
  decisions: { readonly yes: readonly string[]; readonly no: readonly string[] },
  postponed: readonly Postponement[],
  recent: readonly string[],
): string {
  const keys = (names: readonly string[]) => names.map(wishNameKey).sort().join(",");
  const records = postponed
    .map((p) => `${wishNameKey(p.name)}:${p.times}:${p.postponedAt.toISOString()}`)
    .sort()
    .join(",");
  return [
    userId,
    keys(decisions.yes),
    keys(decisions.no),
    records,
    recent.map(wishNameKey).join(","),
  ].join("|");
}

/** The catalog cards of the names, in their order; a name outside the catalog is left out. */
function cardsNamed(
  names: readonly string[],
  known: ReadonlyMap<string, CollectorCard>,
): CollectorCard[] {
  return names.flatMap((name) => {
    const card = known.get(wishNameKey(name));
    return card ? [card] : [];
  });
}

async function bufferOf(deps: StreamDependencies, userId: string): Promise<number> {
  return (await deps.stock?.buffer?.(userId)) ?? REPLENISH_BUFFER;
}

/** The mix and the pool of the request: the candidates of the zone, each with its weights (US-ENT-12). */
function mixAndPool(
  account: {
    readonly cards: readonly CollectorCard[];
    readonly names: readonly string[];
    readonly yes: readonly string[];
    readonly no: readonly string[];
  },
  postponed: readonly Postponement[],
  zone: number | undefined,
): { mix: Mix; open: CollectorCard[]; live: CollectorCard[] } {
  const wished = new Set(account.names.map(wishNameKey));
  const open = account.cards.filter(
    (c) => c.state === "missing" && !wished.has(wishNameKey(c.species)),
  );
  const mix = mixOf({
    cards: account.cards,
    yes: account.yes,
    no: account.no,
    names: account.names,
    postponed,
  });
  const live = open.filter((c) => zone === undefined || c.lightZone === zone);
  return { mix, open, live };
}

/**
 * The stack of the account (US-ENT-12): the next `options.limit` cards after the `options.hold` cards, drawn from the
 * learning mix. The answer names the reason only when the account has no candidate at all (P-09); `more` says whether a
 * candidate is left beyond the held cards and this page.
 */
export async function suggestionStream(
  deps: StreamDependencies,
  userId: string,
  timeZone: string,
  options: StreamOptions,
): Promise<SuggestionPage> {
  const { zone, limit, hold } = options;
  const account = await accountOf(deps, userId, timeZone);
  if (account.catalogEmpty) {
    return { suggestions: [], empty: EMPTY_CATALOG, zoneFilter: null, more: false };
  }
  const [postponed, recent] = await Promise.all([
    deps.postponements.postponed(userId),
    deps.postponements.recentDecisions(userId, DAMPING_WINDOW),
  ]);
  const oldestFirst = [...recent].reverse();
  const { mix, open, live } = mixAndPool(account, postponed, zone);
  const known = new Map(account.cards.map((c) => [wishNameKey(c.species), c] as const));
  const page = drawPage({
    pool: entriesOf(live, mix, genusSizesOf(open)),
    mix,
    state: stateOf(userId, account, postponed, recent),
    limit,
    hold,
    history: [...cardsNamed(oldestFirst, known), ...cardsNamed(hold, known)],
  });
  const suggestions = page.cards.map((e) => suggestionFor(e, mix.taste.tally, account.stock));
  return {
    suggestions: await withAttributes(suggestions, deps.attributes),
    empty:
      page.cards.length > 0 || live.length > 0 ? null : emptyOf(zone, live, NOTHING_LEFT, account),
    zoneFilter:
      zone === undefined
        ? null
        : zoneFilterOf(zone, live.length, await bufferOf(deps, userId), account.stock),
    more: page.more,
  };
}
