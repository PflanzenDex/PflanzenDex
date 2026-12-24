import type { Pool } from "pg";
import type { FieldSource, SpeciesSourcesStore } from "@pflanzendex/core";
import { withAccount } from "../../kernel/index.ts";

// The latest version of a field decides: a value that a person entered or corrected later has no open source of its own.
const LATEST = `select field, source, link from (
    select distinct on (field) field, source, link from catalog_field_provenance
     where species_id = $1 order by field, version desc
  ) latest
  where source is not null and link is not null order by field`;

/** The open source of each catalog field that has one (FR-BES-25); the row rule shows only visible species (P-04). */
export class SpeciesSourcesPostgres implements SpeciesSourcesStore {
  constructor(private readonly pool: Pool) {}

  async fieldSources(userId: string, speciesId: string): Promise<readonly FieldSource[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<FieldSource>(LATEST, [speciesId]),
    );
    return r.rows;
  }
}
