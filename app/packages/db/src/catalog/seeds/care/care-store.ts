// The SQL of the care writes (FR-BES-30, DM-BES-06): the entries a Latin name matches, the fill of one unknown care column,
// the one version bump of an entry and its provenance row. The owner connection runs them under `app.catalog_fill`.
import type { PoolClient } from "pg";
import type { SeedSource } from "../seed-types.ts";

/** The care columns of a species (`dormancy` is two columns, written together by `setDormancyIfUnknown`). */
export type CareColumn = "difficulty" | "watering_hint" | "substrate";

/** The provenance fields of a care value (the names of `catalog_field_provenance`, DM-BES-06). */
export type CareField = CareColumn | "dormancy";

/** The approved entries that a name key matches as a Latin name or a synonym (FR-BES-29), in id order. */
export async function matchSpeciesIds(client: PoolClient, norm: string): Promise<string[]> {
  const r = await client.query<{ id: string }>(
    `select distinct n.species_id as id from species_name n
       join species s on s.id = n.species_id
      where n.field in ('latin', 'synonym') and n.norm = $1 and species_status(s.id) is not null
      order by id`,
    [norm],
  );
  return r.rows.map((row) => row.id);
}

/** Sets one care column when the entry has no value in it; false when the entry has one already (FR-BES-19). */
export async function setIfUnknown(
  client: PoolClient,
  id: string,
  column: CareColumn,
  value: number | string,
): Promise<boolean> {
  const r = await client.query(
    `update species set ${column} = $2 where id = $1 and ${column} is null`,
    [id, value],
  );
  return r.rowCount === 1;
}

/** Sets the start and the end of the dormancy together, only when the entry has neither (one field, DM-BES-01). */
export async function setDormancyIfUnknown(
  client: PoolClient,
  id: string,
  from: string,
  until: string,
): Promise<boolean> {
  const r = await client.query(
    `update species set dormancy_from = $2, dormancy_until = $3
      where id = $1 and dormancy_from is null and dormancy_until is null`,
    [id, from, until],
  );
  return r.rowCount === 1;
}

/** One new catalog version of the entry (FR-BES-12); returns it, for the provenance rows of the same file. */
export async function bumpVersion(client: PoolClient, id: string): Promise<number> {
  const r = await client.query<{ version: number }>(
    "update species set version = version + 1 where id = $1 returning version",
    [id],
  );
  const version = r.rows[0]?.version;
  if (version === undefined) throw new Error(`the entry ${id} is not in the catalog`);
  return version;
}

/** One care value to record: the entry, the catalog version it rose to, the field, the text and its source. */
export interface CareProvenance {
  readonly speciesId: string;
  readonly version: number;
  readonly field: CareField;
  readonly value: string;
  readonly source: SeedSource;
}

/** One provenance row of a care value: origin `source`, its link, license and day (DM-BES-06). */
export async function saveCareProvenance(client: PoolClient, p: CareProvenance): Promise<void> {
  const { source } = p;
  await client.query(
    `insert into catalog_field_provenance (species_id, field, version, value, origin, source, link, license, retrieved_on)
     values ($1, $2, $3, $4, 'source', $5, $6, $7, $8)`,
    [
      p.speciesId,
      p.field,
      p.version,
      p.value,
      source.source,
      source.url,
      source.license,
      source.retrievedOn,
    ],
  );
}
