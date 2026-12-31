// The SQL of the seed writes (US-BES-12, FR-BES-29): the lookups of an entry by its names or GBIF key, and the inserts of
// an entry, its names and its trade names. The rows are written by seed-apply.ts; the runner runs them under the lock.
import type { PoolClient } from "pg";
import { nameKey } from "./name-key.ts";
import type { SeedListSource } from "./seed-types.ts";

/** The columns of a new entry; a cultivar has its species, no family and no GBIF key. */
export interface EntryValues {
  readonly id: string;
  readonly latin: string;
  readonly genus: string;
  readonly epithet: string | null;
  readonly cultivar: string | null;
  readonly parent: string | null;
  readonly german: string | null;
  readonly english: string | null;
  readonly familyLatin: string | null;
  readonly familyGerman: string | null;
  readonly gbif: number | null;
  readonly source: string;
}

/** The entry a Latin name or synonym of a name key belongs to (approved entries only; a cultivar only when asked). */
export async function findEntry(
  client: PoolClient,
  norm: string,
  speciesOnly: boolean,
): Promise<string | null> {
  const r = await client.query<{ id: string }>(
    `select n.species_id as id from species_name n
       join species s on s.id = n.species_id
      where n.field in ('latin', 'synonym') and n.norm = $1 and species_status(s.id) is not null
        and (s.cultivar is null or not $2::boolean)
      order by n.species_id limit 1`,
    [norm, speciesOnly],
  );
  return r.rows[0]?.id ?? null;
}

/**
 * The approved entry of a genus alone that a name key belongs to, a Latin name before a synonym: the species a cultivar
 * without a species links to (`parentAmong` of the approval code, owner decision 2026-12-31).
 */
export async function findGenusEntry(client: PoolClient, norm: string): Promise<string | null> {
  const r = await client.query<{ id: string }>(
    `select n.species_id as id from species_name n
       join species s on s.id = n.species_id
      where n.field in ('latin', 'synonym') and n.norm = $1 and species_status(s.id) in ('curated', 'reviewed')
        and s.cultivar is null and s.epithet is null
      order by (n.field = 'latin') desc, n.species_id limit 1`,
    [norm],
  );
  return r.rows[0]?.id ?? null;
}

/** The approved species that holds a GBIF accepted key (the fold of FR-BES-29). */
export async function findByGbif(client: PoolClient, key: number): Promise<string | null> {
  const r = await client.query<{ id: string }>(
    "select id from species where gbif_accepted_key = $1 and species_status(id) is not null limit 1",
    [key],
  );
  return r.rows[0]?.id ?? null;
}

/** Adds names as synonyms of an existing entry; a name it already has is no change. */
export async function addSynonyms(
  client: PoolClient,
  id: string,
  names: readonly string[],
): Promise<void> {
  await client.query(
    `insert into species_name (species_id, field, display, norm)
     select $1, 'synonym', d, n from unnest($2::text[], $3::text[]) as t(d, n)
     on conflict (species_id, field, norm) do nothing`,
    [id, names, names.map(nameKey)],
  );
}

/**
 * Stores the trade names of a cultivar with the source that states each one (FR-BES-29: its link and its day); returns
 * the names another entry holds (not stored, reported).
 */
export async function storeTradeNames(
  client: PoolClient,
  id: string,
  names: readonly { name: string; source: SeedListSource | null }[],
): Promise<string[]> {
  if (names.length === 0) return [];
  const norms = names.map((n) => nameKey(n.name));
  const stored = await client.query<{ norm: string }>(
    `insert into species_name (species_id, field, display, norm, source, link, license, retrieved_on)
     select $1, 'trade', d, n, s, l, c, r::date
       from unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[]) as t(d, n, s, l, c, r)
     on conflict (norm) where field = 'trade' do nothing returning norm`,
    [
      id,
      names.map((n) => n.name),
      norms,
      names.map((n) => n.source?.source ?? null),
      names.map((n) => n.source?.url ?? null),
      names.map((n) => n.source?.license ?? null),
      names.map((n) => n.source?.retrievedOn ?? null),
    ],
  );
  const written = new Set(stored.rows.map((r) => r.norm));
  return names.filter((_, i) => !written.has(norms[i] ?? "")).map((n) => n.name);
}

/** The entry's Latin, German and English names and its synonyms, as the search reads them (FR-BES-02, US-BES-10). */
export async function insertNames(
  client: PoolClient,
  id: string,
  names: readonly { field: "latin" | "german" | "english" | "synonym"; display: string }[],
): Promise<void> {
  await client.query(
    `insert into species_name (species_id, field, display, norm)
     select $1, f, d, n from unnest($2::text[], $3::text[], $4::text[]) as t(f, d, n)`,
    [
      id,
      names.map((n) => n.field),
      names.map((n) => n.display),
      names.map((n) => nameKey(n.display)),
    ],
  );
}

/** Opens the entry: its review case (curated, operator) first, then the species, as the operator batch does. */
export async function insertEntry(
  client: PoolClient,
  operator: string,
  v: EntryValues,
): Promise<void> {
  await client.query(
    "insert into review_case (account_id, object_kind, object_id, status) values ($1, 'species', $2, 'curated')",
    [operator, v.id],
  );
  await client.query(
    `insert into species (id, created_by, latin_name, genus, epithet, cultivar, parent_species_id, german_name,
       english_name, family_latin, family_german, gbif_accepted_key, source)
     values ($1, 'operator', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      v.id,
      v.latin,
      v.genus,
      v.epithet,
      v.cultivar,
      v.parent,
      v.german,
      v.english,
      v.familyLatin,
      v.familyGerman,
      v.gbif,
      v.source,
    ],
  );
}
