// Pool cap (TE-12, #2967, US-POK-02, round 5): a run keeps at most POOL_LIMIT accepted species, ranked by evidence.
// The rank: 1) the evidence tier. Tier 1: a houseplant list, the Wikidata houseplant use (P366) or the English category
// "House plants" lists the species. Tier 2: a German Wikipedia article. Tier 3: the rest of the houseplant scope.
// 2) More sources that list the species first. 3) The canonical name in plain text order, then the GBIF key. A start-list
// duplicate is always kept and does not count toward the limit. Nothing is dropped silently: each cut species goes into
// the cut-off file with its rank, tier and sources (P-10).
import { listingKey } from "../collect/listing.ts";
import type { Listing } from "../collect/listing.ts";
import type { ItemFacts } from "../collect/wikidata.ts";
import { nameKey } from "../identity.ts";
import type { Matched } from "../resolve/match.ts";
import { startVia } from "../rows/dedupe.ts";
import type { StartKeys } from "../rows/row-types.ts";

/** The most accepted species the run counts toward the limit (owner answer 2026-12-18); the rest go to the cut-off file. */
export const POOL_LIMIT = 800;

const EN_HOUSEPLANT_CATEGORY = "Category:House plants";

/** The evidence tiers, best first: explicit houseplant lists, a German article, the rest of the houseplant scope. */
const TIER = { explicit: 1, german: 2, other: 3 } as const;
type Tier = (typeof TIER)[keyof typeof TIER];

const DE_WIKIPEDIA = "https://de.wikipedia.org/";

/** One accepted species (one GBIF accepted key), however many candidate names fold into it. */
interface Group {
  readonly gbifKey: number;
  readonly canonicalName: string;
  readonly wikidataId: string | null;
  readonly members: readonly Matched[];
  readonly listings: readonly Listing[];
  readonly tier: Tier;
  readonly hasDe: boolean;
  readonly startDuplicate: boolean;
}

interface CutSpecies {
  readonly rank: number;
  readonly tier: Tier;
  /** The distinct collect sources that list the species. */
  readonly sources: number;
  readonly canonicalName: string;
  readonly gbifKey: number;
  readonly wikidataId: string | null;
  readonly hasDe: boolean;
  readonly listings: readonly Listing[];
}

interface TierCount {
  readonly eligible: number;
  readonly kept: number;
  readonly cut: number;
}

export interface PoolRun {
  readonly limit: number;
  /** The accepted species that count toward the limit (start-list duplicates excluded). */
  readonly eligible: number;
  readonly startDuplicates: number;
  /** The species kept: the counted ones up to the limit, plus the start-list duplicates. */
  readonly keptSpecies: number;
  /** The matched names of the kept species, in the order of the match: they go on to names and cultivars. */
  readonly kept: readonly Matched[];
  readonly cut: readonly CutSpecies[];
  readonly tiers: Readonly<Record<"1" | "2" | "3", TierCount>>;
}

// A houseplant list or the Wikidata houseplant use (the third houseplant kind, the category, is not explicit by itself).
const isTier1 = (l: Listing): boolean =>
  (l.role === "houseplant" && l.kind !== "category") ||
  (l.wiki === "en" && l.kind === "category" && l.title === EN_HOUSEPLANT_CATEGORY);

/** A German article: a de.wikipedia reference of the candidate, or the sitelink of its Wikidata item. */
function hasDeArticle(m: Matched, items: ReadonlyMap<string, ItemFacts>): boolean {
  if (m.candidate.refs.some((r) => r.url.startsWith(DE_WIKIPEDIA))) return true;
  const id = m.candidate.wikidataId;
  return id !== null && items.get(id)?.sitelinks.dewiki !== undefined;
}

/** The distinct collect sources of the members of one species. */
function distinctListings(members: readonly Matched[]): Listing[] {
  const out = new Map<string, Listing>();
  for (const m of members) {
    for (const l of m.candidate.listedBy) out.set(listingKey(l), l);
  }
  return [...out.values()];
}

/** The accepted species: the matched candidates grouped by their GBIF accepted key. */
function groupsOf(
  matched: readonly Matched[],
  items: ReadonlyMap<string, ItemFacts>,
  starts: StartKeys,
): Group[] {
  const byKey = new Map<number, Matched[]>();
  for (const m of matched) byKey.set(m.gbif.key, [...(byKey.get(m.gbif.key) ?? []), m]);
  return [...byKey].map(([gbifKey, members]) => {
    const listings = distinctListings(members);
    const hasDe = members.some((m) => hasDeArticle(m, items));
    return {
      gbifKey,
      canonicalName: members[0]?.gbif.canonicalName ?? "",
      wikidataId:
        members.find((m) => m.candidate.wikidataId !== null)?.candidate.wikidataId ?? null,
      members,
      listings,
      tier: listings.some(isTier1) ? TIER.explicit : hasDe ? TIER.german : TIER.other,
      hasDe,
      startDuplicate: members.some((m) => startVia(m.gbif.key, nameKey(m.parts), starts) !== null),
    };
  });
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The rank order: the tier, then the sources (more first), then the name, then the GBIF key. */
function byRank(a: Group, b: Group): number {
  return (
    a.tier - b.tier ||
    b.listings.length - a.listings.length ||
    compareText(a.canonicalName, b.canonicalName) ||
    a.gbifKey - b.gbifKey
  );
}

function cutOf(g: Group, rank: number): CutSpecies {
  return {
    rank,
    tier: g.tier,
    sources: g.listings.length,
    canonicalName: g.canonicalName,
    gbifKey: g.gbifKey,
    wikidataId: g.wikidataId,
    hasDe: g.hasDe,
    listings: g.listings,
  };
}

function tierCounts(counted: readonly Group[], keptKeys: ReadonlySet<number>): PoolRun["tiers"] {
  const count = (tier: Tier): TierCount => {
    const inTier = counted.filter((g) => g.tier === tier);
    const kept = inTier.filter((g) => keptKeys.has(g.gbifKey)).length;
    return { eligible: inTier.length, kept, cut: inTier.length - kept };
  };
  return {
    "1": count(TIER.explicit),
    "2": count(TIER.german),
    "3": count(TIER.other),
  };
}

/**
 * Applies the limit to the accepted species of a run. `matched` holds the candidates of the match (several names may fold
 * into one species); the limit counts species, not names. Start-list duplicates are always kept and not counted.
 */
export function capPool(
  matched: readonly Matched[],
  items: ReadonlyMap<string, ItemFacts>,
  starts: StartKeys,
  limit = POOL_LIMIT,
): PoolRun {
  const groups = groupsOf(matched, items, starts);
  const counted = groups.filter((g) => !g.startDuplicate).sort(byRank);
  const keptCounted = counted.slice(0, limit);
  const keptKeys = new Set([
    ...keptCounted.map((g) => g.gbifKey),
    ...groups.filter((g) => g.startDuplicate).map((g) => g.gbifKey),
  ]);
  return {
    limit,
    eligible: counted.length,
    startDuplicates: groups.length - counted.length,
    keptSpecies: keptKeys.size,
    kept: matched.filter((m) => keptKeys.has(m.gbif.key)),
    cut: counted.slice(limit).map((g, i) => cutOf(g, limit + i + 1)),
    tiers: tierCounts(counted, new Set(keptCounted.map((g) => g.gbifKey))),
  };
}
