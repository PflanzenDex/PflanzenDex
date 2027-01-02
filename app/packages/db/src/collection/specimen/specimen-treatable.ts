import type { Pool } from "pg";
import { withAccount } from "../../kernel/index.ts";

/**
 * Every active specimen with its marker, its species ID and its place ID or null, cuttings included, for the treatment
 * form (US-BEH-01).
 */
export async function treatableSpecimens(pool: Pool, userId: string) {
  const r = await withAccount(pool, userId, (c) =>
    c.query<{
      id: string;
      name: string;
      marker: string | null;
      speciesId: string;
      locationId: string | null;
    }>(
      `select id, name, marker, species_id as "speciesId", location_id as "locationId"
         from specimen where status <> 'archived' order by lower(name), id`,
    ),
  );
  return r.rows;
}
