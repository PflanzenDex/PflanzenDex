import { appError, failed, ok } from "../../../kernel";
import type { Result, SourceClient } from "../../../kernel";
import { asText, dig } from "../types";
import type { FailureReason, SynonymMap, TaxonFailure, TaxonLineage } from "../types";
import { taxonInfo, tnrsMatch } from "./requests";

const BATCH = 100; // names per TNRS request (assumption)

export interface Resolution {
  readonly resolved: ReadonlyMap<string, TaxonLineage>;
  readonly failures: readonly TaxonFailure[];
}

interface Hit {
  readonly ottId: number;
  readonly acceptedName: string;
}

const invalid = (what: string) => failed(appError("source.response_invalid", { cause: what }));

/**
 * Best exact hit of a TNRS result: land plant, rank species. A synonym hit counts (renamed genus) and is kept under
 * the accepted name; approximate hits are ignored.
 */
function pick(result: unknown): Hit | FailureReason {
  const matches = dig(result, "matches");
  if (!Array.isArray(matches)) return "taxonomy.no_match";
  const exact = matches.filter((m) => dig(m, "is_approximate_match") !== true);
  if (exact.length === 0) return "taxonomy.no_match";
  const species = exact.filter((m) => dig(m, "taxon", "rank") === "species");
  const best = species.find((m) => dig(m, "is_synonym") !== true) ?? species[0];
  const ottId = dig(best, "taxon", "ott_id");
  const acceptedName = asText(dig(best, "taxon", "unique_name") ?? dig(best, "taxon", "name"));
  if (best === undefined) return "taxonomy.not_species";
  return typeof ottId === "number" && acceptedName !== null
    ? { ottId, acceptedName }
    : "taxonomy.no_match";
}

async function lineageOf(sources: SourceClient, hit: Hit): Promise<Result<Outcome>> {
  const r = await sources.get(taxonInfo(hit.ottId));
  if (!r.ok) return r;
  if (r.value.kind === "not_found") return ok("taxonomy.lineage_missing");
  const lineage = dig(r.value.data, "lineage");
  if (!Array.isArray(lineage)) return invalid("taxon_info without lineage");
  const named = (rank: string) =>
    asText(
      dig(
        lineage.find((l) => dig(l, "rank") === rank),
        "name",
      ),
    );
  const genus = named("genus") ?? hit.acceptedName.split(" ")[0] ?? null;
  if (genus === null) return ok("taxonomy.lineage_missing");
  return ok({
    ...hit,
    genus,
    family: named("family"),
    order: named("order"),
    provenance: r.value.provenance,
  });
}

type Outcome = TaxonLineage | FailureReason;

async function resolveOne(sources: SourceClient, result: unknown): Promise<Result<Outcome>> {
  const hit = pick(result);
  return typeof hit === "string" ? ok(hit) : lineageOf(sources, hit);
}

/** A name sent to TNRS for one catalog name (US-POK-03): the catalog name itself first, then its synonyms in turn. */
interface Lookup {
  /** The catalog name the taxon is stored under. */
  readonly latinName: string;
  /** The name sent to TNRS in this round. */
  readonly query: string;
  /** The synonyms still to try after `query`, in order. */
  readonly later: readonly string[];
  /** True once `query` is a synonym: a miss then moves on, and the failure stays `taxonomy.no_match`. */
  readonly viaSynonym: boolean;
}

interface Into {
  resolved: Map<string, TaxonLineage>;
  failures: TaxonFailure[];
}

/** One TNRS request for `names`: the answer of each name (`undefined` when TNRS answers none for it). */
async function matchNames(
  sources: SourceClient,
  names: readonly string[],
): Promise<Result<ReadonlyMap<string, unknown>>> {
  const r = await sources.get(tnrsMatch(names));
  if (!r.ok) return r;
  const results = r.value.kind === "found" ? dig(r.value.data, "results") : [];
  if (!Array.isArray(results)) return invalid("tnrs without results");
  return ok(
    new Map(
      names.map((name): [string, unknown] => [name, results.find((x) => dig(x, "name") === name)]),
    ),
  );
}

/**
 * A name without a species hit: it moves on to its next synonym when it has one (US-POK-03), else it is listed with its
 * reason (P-10). A miss of a synonym stays `taxonomy.no_match`.
 */
function settle(p: Lookup, reason: FailureReason, into: Into, next: Lookup[]): void {
  const [synonym, ...later] = p.later;
  if (synonym !== undefined && (p.viaSynonym || reason === "taxonomy.no_match")) {
    next.push({ latinName: p.latinName, query: synonym, later, viaSynonym: true });
    return;
  }
  into.failures.push({
    latinName: p.latinName,
    reason: p.viaSynonym ? "taxonomy.no_match" : reason,
  });
}

/** One TNRS request for a batch of lookups, then the lineage of each species hit. */
async function lookBatch(
  sources: SourceClient,
  batch: readonly Lookup[],
  into: Into,
  next: Lookup[],
): Promise<Result<void>> {
  const answers = await matchNames(sources, [...new Set(batch.map((p) => p.query))]);
  if (!answers.ok) return answers;
  for (const p of batch) {
    const one = await resolveOne(sources, answers.value.get(p.query));
    if (!one.ok) return one;
    if (typeof one.value === "string") settle(p, one.value, into, next);
    else into.resolved.set(p.latinName, one.value);
  }
  return ok(undefined);
}

/** One round over `pending`: a batch after the other, the names left for the next round come back. */
async function lookUp(
  sources: SourceClient,
  pending: readonly Lookup[],
  into: Into,
): Promise<Result<Lookup[]>> {
  const next: Lookup[] = [];
  for (let i = 0; i < pending.length; i += BATCH) {
    const done = await lookBatch(sources, pending.slice(i, i + BATCH), into, next);
    if (!done.ok) return done;
  }
  return ok(next);
}

/**
 * OpenTree TNRS (land plants, rank species), then the lineage per hit. A name without a species hit is looked up again
 * under each synonym in turn, one round per synonym; the first species hit wins and is stored under the catalog name
 * (US-POK-03). A source failure aborts (kept tree stays).
 */
export async function resolveLineages(
  sources: SourceClient,
  names: readonly string[],
  synonyms: SynonymMap = new Map(),
): Promise<Result<Resolution>> {
  const into: Into = { resolved: new Map(), failures: [] };
  let pending: readonly Lookup[] = names.map((latinName) => ({
    latinName,
    query: latinName,
    later: synonyms.get(latinName) ?? [],
    viaSynonym: false,
  }));
  while (pending.length > 0) {
    const next = await lookUp(sources, pending, into);
    if (!next.ok) return next;
    pending = next.value;
  }
  return ok(into);
}
