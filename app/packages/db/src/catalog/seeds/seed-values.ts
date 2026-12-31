// The values of a seed row as the database columns, provenance rows and name rows take them (DM-BES-06, DM-VAR-01).
import { parseLatin } from "@pflanzendex/core";
import type { SeedListSource, SeedRow, SeedSource } from "./seed-types.ts";
import type { EntryValues } from "./seed-store.ts";

/** The fields of `catalog_field_provenance` that a seed value can have (DM-BES-06). */
export type ProvenanceField =
  | "latin_name"
  | "german_name"
  | "english_name"
  | "family_latin"
  | "family_german"
  | "gbif_accepted_key"
  | "synonyms"
  | "trade_names";

/**
 * One value of a created entry with the source that states it; the runner stores it with owner rights. Origin `source`
 * carries its source; origin `operator` has none (the trade names that no single source states all of, ADR 0026).
 */
export interface PendingProvenance {
  readonly speciesId: string;
  readonly field: ProvenanceField;
  readonly value: string;
  readonly origin: "source" | "operator";
  readonly source: SeedSource | null;
}

type NameField = "latin" | "german" | "english" | "synonym";

/** The columns of a species row (`latin` is its normal form, `Genus epithet`). */
export function speciesValues(id: string, row: SeedRow, source: string): EntryValues {
  const name = parseLatin(row.latin);
  if (!name) throw new Error(`not a species name: ${row.latin}`);
  return {
    id,
    latin: row.latin,
    genus: name.genus,
    epithet: name.epithet,
    cultivar: null,
    parent: null,
    german: row.german,
    english: row.english,
    familyLatin: row.familyLatin,
    familyGerman: row.familyGerman,
    gbif: row.gbifAcceptedKey,
    source,
  };
}

/** The genus of a Latin name: its first word (`Genus` of `Genus 'Cultivar'` or of `Genus epithet 'Cultivar'`). */
export function genusOf(latin: string): string {
  return latin.split(" ")[0] ?? "";
}

/**
 * The columns of a cultivar row: its species is the parent, its Latin name is `Genus epithet 'Cultivar'` (DM-VAR-01). A
 * cultivar without a species is `Genus 'Cultivar'` with a parent only when the genus alone is an approved entry.
 */
export function cultivarValues(
  id: string,
  parent: string | null,
  row: SeedRow,
  source: string,
): EntryValues {
  const name =
    row.species === null ? { genus: genusOf(row.latin), epithet: null } : parseLatin(row.species);
  if (!name) throw new Error(`not a species name: ${row.species ?? ""}`);
  return {
    id,
    latin: row.latin,
    genus: name.genus,
    epithet: name.epithet,
    cultivar: row.cultivar,
    parent,
    german: row.german,
    english: row.english,
    familyLatin: null,
    familyGerman: null,
    gbif: null,
    source,
  };
}

/**
 * The source of each trade name (FR-BES-29, ADR 0026): the first source that states the name, a non-shop source first.
 * Null only for a name that no source states, which the check refuses.
 */
export function tradeNameSources(row: SeedRow): { name: string; source: SeedListSource | null }[] {
  const sources = row.sources.tradeNames ?? [];
  return row.tradeNames.map((name) => {
    const stating = sources.filter((s) => s.items.includes(name));
    return { name, source: stating.find((s) => s.source !== "shop") ?? stating[0] ?? null };
  });
}

/**
 * The provenance row of the trade names (DM-BES-06): one list for the entry. It cites a source only when one source
 * object states all of its names (a non-shop source first); otherwise origin `operator` with no source.
 */
function tradeProvenance(id: string, row: SeedRow): PendingProvenance {
  const sources = row.sources.tradeNames ?? [];
  const covering = sources.filter((s) => row.tradeNames.every((n) => s.items.includes(n)));
  const source = covering.find((s) => s.source !== "shop") ?? covering[0] ?? null;
  return {
    speciesId: id,
    field: "trade_names",
    value: row.tradeNames.join("; "),
    origin: source ? "source" : "operator",
    source,
  };
}

/** The provenance of a created entry: one row per set value with its source (DM-BES-06). */
export function provenanceOf(id: string, row: SeedRow): PendingProvenance[] {
  const out: PendingProvenance[] = [];
  const add = (
    field: ProvenanceField,
    value: string | number | null,
    source: SeedSource | undefined,
  ) => {
    if (value !== null && source) {
      out.push({ speciesId: id, field, value: String(value), origin: "source", source });
    }
  };
  add("latin_name", row.latin, row.sources.latin);
  add("german_name", row.german, row.sources.german);
  add("english_name", row.english, row.sources.english);
  add("family_latin", row.familyLatin, row.sources.familyLatin);
  add("family_german", row.familyGerman, row.sources.familyGerman);
  add("gbif_accepted_key", row.gbifAcceptedKey, row.sources.gbifAcceptedKey);
  if (row.synonyms.length > 0) add("synonyms", row.synonyms.join("; "), row.sources.synonyms?.[0]);
  if (row.tradeNames.length > 0) out.push(tradeProvenance(id, row));
  return out;
}

/** The names of a created entry as the name table holds them (trade names are written by `storeTradeNames`). */
export function namesOf(row: SeedRow): { field: NameField; display: string }[] {
  const names: { field: NameField; display: string }[] = [{ field: "latin", display: row.latin }];
  if (row.german !== null) names.push({ field: "german", display: row.german });
  if (row.english !== null) names.push({ field: "english", display: row.english });
  for (const synonym of row.synonyms) names.push({ field: "synonym", display: synonym });
  return names;
}
