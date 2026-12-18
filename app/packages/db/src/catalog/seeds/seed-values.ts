// The values of a seed row as the database columns, provenance rows and name rows take them (DM-BES-06, DM-VAR-01).
import { parseLatin } from "@pflanzendex/core";
import type { SeedRow, SeedSource } from "./seed-types.ts";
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

/** One value of a created entry with the source that states it; the runner stores it with owner rights. */
export interface PendingProvenance {
  readonly speciesId: string;
  readonly field: ProvenanceField;
  readonly value: string;
  readonly source: SeedSource;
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

/** The columns of a cultivar row: its species is the parent, its Latin name is `Genus epithet 'Cultivar'` (DM-VAR-01). */
export function cultivarValues(
  id: string,
  parent: string,
  row: SeedRow,
  source: string,
): EntryValues {
  const name = parseLatin(row.species ?? "");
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

/** The provenance of a created entry: one row per set value with its source (DM-BES-06). */
export function provenanceOf(id: string, row: SeedRow): PendingProvenance[] {
  const out: PendingProvenance[] = [];
  const add = (
    field: ProvenanceField,
    value: string | number | null,
    source: SeedSource | undefined,
  ) => {
    if (value !== null && source) out.push({ speciesId: id, field, value: String(value), source });
  };
  add("latin_name", row.latin, row.sources.latin);
  add("german_name", row.german, row.sources.german);
  add("english_name", row.english, row.sources.english);
  add("family_latin", row.familyLatin, row.sources.familyLatin);
  add("family_german", row.familyGerman, row.sources.familyGerman);
  add("gbif_accepted_key", row.gbifAcceptedKey, row.sources.gbifAcceptedKey);
  if (row.synonyms.length > 0) add("synonyms", row.synonyms.join("; "), row.sources.synonyms?.[0]);
  if (row.tradeNames.length > 0)
    add("trade_names", row.tradeNames.join("; "), row.sources.tradeNames?.[0]);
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
