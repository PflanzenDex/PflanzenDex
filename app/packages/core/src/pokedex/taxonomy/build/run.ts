import type { CatalogNames, SynonymMap, TaxonomyStore } from "../types";
import { buildTaxonomy, normalizeNames, synonymLists } from "./build";
import type { SourceClient } from "../../../kernel";

export const TAXONOMY_JOB_TYPE = "pokedex.build_taxonomy";

// cyrb53 constants: the multipliers, the mixing factors, the bit shifts and the 53-bit split of the result.
const CYRB_MULTIPLIER_A = 2654435761;
const CYRB_MULTIPLIER_B = 1597334677;
const CYRB_MIX_A = 2246822507;
const CYRB_MIX_B = 3266489909;
const CYRB_SHIFT_WIDE = 16;
const CYRB_SHIFT_NARROW = 13;
const TWO_POW_32 = 4294967296;
const LOW_21_BITS = 2097151;
const HEX_RADIX = 16;

/**
 * Stable hash of the sorted names and their synonyms (cyrb53; not a security measure, only change detection). A name
 * without synonyms contributes its name alone, so a catalog without synonyms keeps its fingerprint (US-POK-03).
 */
export function fingerprintOf(names: readonly string[], synonyms: SynonymMap = new Map()): string {
  const catalog = normalizeNames(names);
  const lists = synonymLists(catalog, synonyms);
  const rows = catalog.map((name) => [name, ...(lists.get(name) ?? [])].join("\t"));
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (const ch of rows.join("\n")) {
    const code = ch.codePointAt(0) ?? 0;
    h1 = Math.imul(h1 ^ code, CYRB_MULTIPLIER_A);
    h2 = Math.imul(h2 ^ code, CYRB_MULTIPLIER_B);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> CYRB_SHIFT_WIDE), CYRB_MIX_A) ^
    Math.imul(h2 ^ (h2 >>> CYRB_SHIFT_NARROW), CYRB_MIX_B);
  h2 =
    Math.imul(h2 ^ (h2 >>> CYRB_SHIFT_WIDE), CYRB_MIX_A) ^
    Math.imul(h1 ^ (h1 >>> CYRB_SHIFT_NARROW), CYRB_MIX_B);
  return (TWO_POW_32 * (LOW_21_BITS & h2) + (h1 >>> 0)).toString(HEX_RADIX);
}

export interface TaxonomyDependencies {
  readonly names: CatalogNames;
  readonly store: TaxonomyStore;
}

/** The synonyms of the catalog; none when the source has no synonyms (US-POK-03). */
async function catalogSynonyms(names: CatalogNames): Promise<SynonymMap> {
  return (await names.synonymsOf?.()) ?? new Map();
}

/**
 * Orders a build when the catalog differs from the stored tree; without a change nothing is queued (US-POK-03). The
 * dedupe key is the fingerprint, so repeated checks while a build is open queue one job.
 */
export async function orderTaxonomyBuild(
  deps: TaxonomyDependencies & {
    /** Queues the job (the API composes it from the job queue; `pokedex` does not depend on `jobs`). */
    readonly order: (type: string, dedupeKey: string) => Promise<void>;
  },
): Promise<"queued" | "up_to_date" | "empty"> {
  const names = normalizeNames(await deps.names.latinNames());
  if (names.length === 0) return "empty";
  const fingerprint = fingerprintOf(names, await catalogSynonyms(deps.names));
  if ((await deps.store.fingerprint()) === fingerprint) return "up_to_date";
  await deps.order(TAXONOMY_JOB_TYPE, fingerprint);
  return "queued";
}

/**
 * Job handler: builds the tree and replaces the stored one atomically. Repeatable (same inputs, same tree). A failure
 * throws with the error code, so the runner records it and retries with backoff (P-10); the old tree stays.
 */
export async function runTaxonomyBuild(
  deps: TaxonomyDependencies & { readonly sources: SourceClient },
  now: Date,
): Promise<void> {
  const names = normalizeNames(await deps.names.latinNames());
  const synonyms = await catalogSynonyms(deps.names);
  const fingerprint = fingerprintOf(names, synonyms);
  if (names.length === 0 || (await deps.store.fingerprint()) === fingerprint) return;
  const built = await buildTaxonomy(deps.sources, names, synonyms);
  if (!built.ok) throw new Error(built.error.code);
  await deps.store.replace({ fingerprint, builtAt: now.toISOString(), ...built.value });
}
