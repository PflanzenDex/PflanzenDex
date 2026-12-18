// US-BES-12, round 6 (#2968): the synonyms of a species for the seed. A synonym enters only when its own GBIF record confirms it
// as a synonym of the accepted key and no other row holds its name; a name that is not a binomial in normal form stays out.
import { normalize } from "@pflanzendex/core";
import { readName } from "../identity.ts";
import type { Candidate, SynonymDrop, SynonymReason } from "./seed-model.ts";
import { synonymKey } from "./seed-model.ts";
import { dayOf, synonymSource } from "./seed-sources.ts";
import type { SeedSource } from "./seed-sources.ts";

export interface Verified {
  readonly retrievedAt: string;
}

/** True when the text is a binomial in normal form: a genus and an epithet, exactly as written. */
export function isBinomial(text: string): boolean {
  const reading = readName(text);
  return reading.kind === "name" && reading.display === text;
}

/** The synonyms of a species that the seed keeps, with their sources, and the ones it leaves out. */
export interface SynonymsOf {
  readonly names: readonly string[];
  readonly sources: readonly SeedSource[];
  readonly dropped: readonly SynonymDrop[];
}

/** A synonym is kept only when GBIF confirms it as a synonym of the accepted key and no other row holds its name. */
export function synonymsOf(
  c: Candidate,
  verified: ReadonlyMap<string, string>,
  taken: Set<string>,
): SynonymsOf {
  const names: string[] = [];
  const sources: SeedSource[] = [];
  const dropped: SynonymDrop[] = [];
  for (const syn of c.sp.synonyms) {
    const verdict = synonymVerdict(c, syn, verified, taken);
    if (typeof verdict === "string") {
      dropped.push({ species: c.latin, synonym: syn, reason: verdict });
      continue;
    }
    taken.add(normalize(syn));
    names.push(syn);
    sources.push(synonymSource(c.sp.gbifKey, dayOf(verdict.retrievedAt), syn));
  }
  return { names, sources, dropped };
}

function synonymVerdict(
  c: Candidate,
  syn: string,
  verified: ReadonlyMap<string, string>,
  taken: ReadonlySet<string>,
): SynonymReason | Verified {
  if (!isBinomial(syn)) return "not-binomial";
  const retrievedAt = c.gbif ? verified.get(synonymKey(c.sp.gbifKey, syn)) : undefined;
  if (retrievedAt === undefined) return "unverified";
  if (taken.has(normalize(syn))) return "row-name";
  return { retrievedAt };
}
