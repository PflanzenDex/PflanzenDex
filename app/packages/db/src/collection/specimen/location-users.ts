import type { Pool } from "pg";
import { withAccount } from "../../kernel/index.ts";

/**
 * The active plants that stand at a location (port "location usage", US-LIC-05): a location with plants is not deleted
 * unnoticed, and the sheet of the location counts them. An archived plant is left out: it cannot be moved
 * (`setLocations` refuses it), so naming it would ask for the impossible. Foreign rows are invisible (P-04).
 */
export async function locationUsers(
  pool: Pool,
  userId: string,
  locationId: string,
): Promise<readonly { kind: "specimen"; id: string; name: string }[]> {
  const r = await withAccount(pool, userId, (c) =>
    c.query<{ kind: "specimen"; id: string; name: string }>(
      `select 'specimen' as kind, id, name from specimen
        where location_id = $1 and status <> 'archived' order by lower(name), id`,
      [locationId],
    ),
  );
  return r.rows;
}
