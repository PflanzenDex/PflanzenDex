// Stage 5, dedupe (TE-12, #2967, US-BES-12): one row per identity. The identity is the name key (genus, epithet, cultivar,
// see identity.ts) together with the GBIF accepted usage key. Names that GBIF folds into one accepted name are one row:
// the other names are recorded as synonyms folded into it (the Dracaena and Sansevieria case). A row that the start list
// already holds is not written again; it is recorded as a duplicate of the start list (P-10: nothing disappears silently).
import { normalize } from "@pflanzendex/core";
import { nameKey } from "../identity.ts";
import type { NameParts } from "../identity.ts";
import type { SourceRef } from "../collect/collect.ts";
import { listingKey } from "../collect/listing.ts";
import type { Listing } from "../collect/listing.ts";
import type { CultivarRow } from "../resolve/cultivars.ts";
import type { Cited } from "../resolve/names.ts";
import { GBIF_LICENSE } from "../resolve/match.ts";
import type { Source } from "../resolve/match.ts";
import { dedupeCultivars } from "./cultivar-rows.ts";
import type {
  Deduped,
  Enriched,
  FoldRecord,
  SpeciesRow,
  StartDuplicate,
  StartKeys,
} from "./row-types.ts";

const gbifCite = (value: string, s: Source): Cited => ({
  value,
  feed: "gbif",
  url: s.url,
  license: GBIF_LICENSE,
  retrievedAt: s.retrievedAt,
});

const refCite = (ref: SourceRef): Cited => ({
  value: ref.title,
  feed: ref.feed,
  url: ref.url,
  license: ref.license,
  retrievedAt: ref.retrievedAt,
});

/** The first value of the members, in candidate order; null when no member has one. */
function firstOf(members: readonly Enriched[], pick: (e: Enriched) => Cited | null): Cited | null {
  for (const m of members) {
    const value = pick(m);
    if (value) return value;
  }
  return null;
}

/** The sources of a row, one per URL: the GBIF answers, the candidate references and the name sources. */
function sourcesOf(members: readonly Enriched[], canonical: string): Cited[] {
  const out = new Map<string, Cited>();
  const put = (c: Cited) => {
    if (!out.has(c.url)) out.set(c.url, c);
  };
  for (const s of members[0]?.matched.sources ?? []) put(gbifCite(canonical, s));
  for (const m of members) {
    for (const ref of m.matched.candidate.refs) put(refCite(ref));
    for (const n of [m.names.de, m.names.en, m.names.familyDe]) if (n) put(n);
  }
  return [...out.values()];
}

/** The candidates of one GBIF key, grouped by it (the order of the candidates is kept). */
function groupByGbifKey(species: readonly Enriched[]): Map<number, Enriched[]> {
  const groups = new Map<number, Enriched[]>();
  for (const e of species) {
    const list = groups.get(e.matched.gbif.key) ?? [];
    list.push(e);
    groups.set(e.matched.gbif.key, list);
  }
  return groups;
}

/** The members with the candidate spelled as the accepted name first; its synonyms follow in candidate order. */
function orderedMembers(members: readonly Enriched[], canonical: string): Enriched[] {
  const primary = members.find((m) => normalize(m.matched.candidate.name) === normalize(canonical));
  return primary ? [primary, ...members.filter((m) => m !== primary)] : [...members];
}

/** The collect sources of the members, each listing once: a species folded from several candidates keeps all of them. */
function listingsOf(members: readonly Enriched[]): Listing[] {
  const out = new Map<string, Listing>();
  for (const m of members) {
    for (const l of m.matched.candidate.listedBy) {
      if (!out.has(listingKey(l))) out.set(listingKey(l), l);
    }
  }
  return [...out.values()];
}

/** The collect sources of each matched species by its GBIF key (the cultivars of a species take them). */
function listedByKey(species: readonly Enriched[]): Map<number, Listing[]> {
  return new Map([...groupByGbifKey(species)].map(([key, members]) => [key, listingsOf(members)]));
}

/** How a group is already held by the start list, or `null` when it is new. */
export function startVia(
  gbifKey: number,
  key: string,
  start: StartKeys,
): StartDuplicate["via"] | null {
  if (start.gbifKeys.has(gbifKey)) return "gbif-key";
  return start.nameKeys.has(key) ? "name-key" : null;
}

interface SpeciesState {
  readonly species: SpeciesRow[];
  readonly folded: FoldRecord[];
  readonly duplicatesOfStart: StartDuplicate[];
  readonly nameKeyOwner: Map<string, string>;
  readonly gbifKeysOut: Set<number>;
}

/** Writes one GBIF group: a duplicate of the start list, a fold into an earlier row, or a row of its own. */
function addGroup(
  state: SpeciesState,
  gbifKey: number,
  members: Enriched[],
  start: StartKeys,
): void {
  const first = members[0];
  if (!first) return;
  const canonical = first.matched.gbif.canonicalName;
  const key = nameKey(first.matched.parts);
  const names = members.map((m) => m.matched.candidate.name);
  const via = startVia(gbifKey, key, start);
  if (via) {
    state.duplicatesOfStart.push({ name: canonical, gbifKey, candidates: names, via });
    return;
  }
  const owner = state.nameKeyOwner.get(key);
  if (owner !== undefined) {
    for (const name of names)
      state.folded.push({ target: owner, folded: name, reason: "same-name-key" });
    return;
  }
  state.nameKeyOwner.set(key, canonical);
  state.gbifKeysOut.add(gbifKey);
  const ordered = orderedMembers(members, canonical);
  const synonyms = ordered.slice(1).map((m) => m.matched.candidate.name);
  for (const name of synonyms)
    state.folded.push({ target: canonical, folded: name, reason: "same-gbif-key" });
  state.species.push({
    nameKey: key,
    gbifKey,
    name: canonical,
    family: first.matched.gbif.family,
    familyDe: firstOf(ordered, (e) => e.names.familyDe),
    de: firstOf(ordered, (e) => e.names.de),
    en: firstOf(ordered, (e) => e.names.en),
    sources: sourcesOf(ordered, canonical),
    synonyms,
    listedBy: listingsOf(ordered),
  });
}

/** Runs stage 5 over the matched species and the cultivars of one run. */
export function dedupe(input: {
  readonly species: readonly Enriched[];
  readonly cultivars: readonly CultivarRow[];
  readonly start: StartKeys;
}): Deduped {
  const state: SpeciesState = {
    species: [],
    folded: [],
    duplicatesOfStart: [],
    nameKeyOwner: new Map<string, string>(),
    gbifKeysOut: new Set<number>(),
  };
  for (const [gbifKey, members] of groupByGbifKey(input.species)) {
    addGroup(state, gbifKey, members, input.start);
  }
  const cultivars = dedupeCultivars(
    input.cultivars,
    state.gbifKeysOut,
    input.start,
    listedByKey(input.species),
  );
  return {
    species: state.species,
    cultivars: cultivars.cultivars,
    folded: state.folded,
    duplicatesOfStart: state.duplicatesOfStart,
    cultivarFolded: cultivars.folded,
    cultivarUnlinked: cultivars.unlinked,
  };
}

/** The start keys of the start list: the GBIF key of each start name that GBIF accepts, and every name key of the list. */
export function startKeys(
  startNameParts: readonly NameParts[],
  startGbifKeys: readonly number[],
): StartKeys {
  return {
    gbifKeys: new Set(startGbifKeys),
    nameKeys: new Set(startNameParts.map((p) => nameKey(p))),
  };
}
