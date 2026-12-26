// Stage 2, match (TE-12, #2967, US-POK-02): every candidate name is checked against GBIF before it can become a row.
// Only an accepted species of the plant kingdom passes. Everything else is skipped with a reason and reported (P-10).
// GBIF answers carry the accepted name, rank, kingdom and family; nothing else is taken from them (P-08).
import { FeedError } from "../source/client.ts";
import type { FeedClient, Fetched } from "../source/client.ts";
import type { Candidate } from "../collect/collect.ts";
import { readName, speciesText } from "../identity.ts";
import type { NameParts } from "../identity.ts";

export const GBIF_MATCH = "https://api.gbif.org/v1/species/match";
const GBIF_SPECIES = "https://api.gbif.org/v1/species";
/** The licence of the GBIF Backbone Taxonomy that the species match reads: its dataset record states CC BY 4.0
 * (https://api.gbif.org/v1/dataset/d7dddbf4-2cf0-4f39-9b2a-bb099caae36c, fetched 2026-12-18). */
export const GBIF_LICENSE = "CC-BY-4.0";
/** A fuzzy GBIF match counts only at or above this confidence (GBIF scale 0 to 100). */
export const FUZZY_MIN_CONFIDENCE = 98;
const INFRASPECIFIC_RANKS = new Set(["SUBSPECIES", "VARIETY", "FORM"]);

export type SkipReason =
  | "invalid-name"
  | "genus-only"
  | "cultivar-name"
  | "unresolved"
  | "higher-rank"
  | "infraspecific"
  | "not-plant"
  | "fuzzy-low-confidence"
  | "not-accepted"
  | "source-error";

export interface Skip {
  readonly candidate: string;
  readonly reason: SkipReason;
  readonly detail: string | null;
}

/** The GBIF facts of an accepted species, as read from the answer (the key is the GBIF accepted usage key). */
export interface GbifRecord {
  readonly key: number;
  readonly canonicalName: string;
  readonly rank: string | null;
  readonly kingdom: string | null;
  readonly family: string | null;
  readonly status: string | null;
  readonly matchType: string | null;
  readonly confidence: number | null;
  readonly acceptedKey: number | null;
}

/** One answer that a value cites: the URL it came from and the time it was retrieved. */
export interface Source {
  readonly url: string;
  readonly retrievedAt: string;
}

/** An accepted plant species: `parts` are the species parts of the GBIF accepted name. */
export interface Accepted {
  readonly parts: NameParts;
  readonly gbif: GbifRecord;
  readonly sources: readonly Source[];
}

/** A candidate that GBIF accepts as a plant species, with the candidate it came from (its Wikidata item, its sources). */
export interface Matched extends Accepted {
  readonly candidate: Candidate;
}

export interface MatchRun {
  readonly matched: readonly Matched[];
  readonly skipped: readonly Skip[];
}

type Verdict = { readonly accepted: Accepted } | { readonly skip: Skip };

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Rec) : {};
const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" ? v : null);

/** Reads a GBIF answer; `null` when the answer carries no usable key (matchType NONE, or no record). */
function record(
  data: unknown,
  keyField: "usageKey" | "key",
  statusField: string,
): GbifRecord | null {
  const r = rec(data);
  const key = num(r[keyField]);
  if (key === null) return null;
  return {
    key,
    canonicalName: text(r.canonicalName) ?? "",
    rank: text(r.rank),
    kingdom: text(r.kingdom),
    family: text(r.family),
    status: text(r[statusField]),
    matchType: text(r.matchType),
    confidence: num(r.confidence),
    acceptedKey: num(r.acceptedUsageKey),
  };
}

const source = (f: Fetched): Source => ({ url: f.url, retrievedAt: f.retrievedAt });

const skip = (candidate: string, reason: SkipReason, detail: string | null): Skip => ({
  candidate,
  reason,
  detail,
});

/** The candidate as a species name to match, or the skip of a text that is not one (genus only, cultivar, invalid). */
function speciesOf(candidate: string): { readonly parts: NameParts } | { readonly skip: Skip } {
  const reading = readName(candidate);
  if (reading.kind === "invalid") return { skip: skip(candidate, "invalid-name", reading.code) };
  if (reading.kind === "genus-only") return { skip: skip(candidate, "higher-rank", reading.genus) };
  if (reading.parts.cultivar) return { skip: skip(candidate, "cultivar-name", reading.display) };
  return { parts: reading.parts };
}

/** Why a GBIF match is not a plant species of rank SPECIES, or `null` when it is one. */
function matchSkip(candidate: string, m: GbifRecord): Skip | null {
  if (m.matchType === null || m.matchType === "NONE") {
    return skip(candidate, "unresolved", null);
  }
  if (m.matchType === "HIGHERRANK") return skip(candidate, "higher-rank", m.canonicalName);
  if (m.kingdom !== "Plantae") return skip(candidate, "not-plant", m.kingdom);
  if (m.rank !== "SPECIES") {
    const reason =
      m.rank !== null && INFRASPECIFIC_RANKS.has(m.rank) ? "infraspecific" : "higher-rank";
    return skip(candidate, reason, m.rank);
  }
  if (m.matchType === "FUZZY" && (m.confidence ?? 0) < FUZZY_MIN_CONFIDENCE) {
    return skip(candidate, "fuzzy-low-confidence", String(m.confidence));
  }
  return null;
}

/** The accepted record of a match: the match itself, or a synonym's accepted record, read by its own key (one more request). */
async function acceptedRecord(
  client: FeedClient,
  candidate: string,
  m: GbifRecord,
  sources: Source[],
): Promise<{ readonly record: GbifRecord } | { readonly skip: Skip }> {
  if (m.status === "ACCEPTED") return { record: m };
  if (m.status !== "SYNONYM" || m.acceptedKey === null) {
    return { skip: skip(candidate, "not-accepted", m.status) };
  }
  const second = await client.getJson("gbif", `${GBIF_SPECIES}/${m.acceptedKey}`);
  sources.push(source(second));
  const s = record(second.data, "key", "taxonomicStatus");
  if (!s || s.status !== "ACCEPTED") {
    return { skip: skip(candidate, "not-accepted", s?.status ?? null) };
  }
  return { record: s };
}

/** Judges one candidate. A GBIF record that is not an accepted plant species becomes a skip, never a row. */
export async function resolveName(client: FeedClient, candidate: string): Promise<Verdict> {
  const species = speciesOf(candidate);
  if ("skip" in species) return species;

  const query = `${GBIF_MATCH}?name=${encodeURIComponent(speciesText(species.parts))}&strict=false`;
  const first = await client.getJson("gbif", query);
  const sources: Source[] = [source(first)];
  const m = record(first.data, "usageKey", "status");
  if (!m) return { skip: skip(candidate, "unresolved", null) };
  const judged = matchSkip(candidate, m);
  if (judged) return { skip: judged };

  const accepted = await acceptedRecord(client, candidate, m, sources);
  if ("skip" in accepted) return accepted;
  const name = readName(accepted.record.canonicalName);
  if (name.kind !== "name") {
    return { skip: skip(candidate, "invalid-name", accepted.record.canonicalName) };
  }
  return { accepted: { parts: name.parts, gbif: accepted.record, sources } };
}

/** Runs stage 2 over the candidates, one after another (the client keeps GBIF serial). A source failure is a skip. */
export async function resolveAll(
  client: FeedClient,
  candidates: readonly Candidate[],
): Promise<MatchRun> {
  const matched: Matched[] = [];
  const skipped: Skip[] = [];
  for (const candidate of candidates) {
    try {
      const verdict = await resolveName(client, candidate.name);
      if ("accepted" in verdict) matched.push({ candidate, ...verdict.accepted });
      else skipped.push(verdict.skip);
    } catch (error) {
      if (!(error instanceof FeedError)) throw error;
      skipped.push(skip(candidate.name, "source-error", error.message));
    }
  }
  return { matched, skipped };
}
