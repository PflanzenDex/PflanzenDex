import type { Pool, PoolClient } from "pg";
import { withAccount } from "../../kernel/index.ts";
import { FOREIGN_KEY, pgError } from "../specimen-shared.ts";

type Named = { kind: "specimen"; id: string; name: string };

/**
 * The active plants that stand at a location (port "location usage", US-LIC-05): a location with active plants is not
 * deleted unnoticed, and the sheet of the location counts them. An archived plant is left out: it does not block the
 * delete (owner decision 2026-12-13), `specimenLocationRelease` lets it go. Foreign rows are invisible (P-04).
 */
export async function locationUsers(
  pool: Pool,
  userId: string,
  locationId: string,
): Promise<readonly Named[]> {
  const r = await withAccount(pool, userId, (c) =>
    c.query<Named>(
      `select 'specimen' as kind, id, name from specimen
        where location_id = $1 and status <> 'archived' order by lower(name), id`,
      [locationId],
    ),
  );
  return r.rows;
}

/**
 * Release step of a location delete (`LocationRelease` of the module `light`, US-LIC-05): the archived plants at the
 * location lose it (`location_id` null; status, date and reason stay) in the transaction of the delete, so the
 * foreign key `specimen_location` no longer holds the location. The active plants stay: they refuse the delete and undo
 * this step. Answers the plants it released, in name order, for the undo. Runs under the row rule (P-04).
 */
export async function locationRelease(
  c: PoolClient,
  locationId: string,
): Promise<readonly Named[]> {
  const r = await c.query<Named>(
    `with released as (
       update specimen set location_id = null where location_id = $1 and status = 'archived' returning id, name
     ) select 'specimen' as kind, id, name from released order by lower(name), id`,
    [locationId],
  );
  return r.rows;
}

/**
 * The undo of `locationRelease` (US-LIC-05): gives the location back to the listed plants that have none now, whatever
 * their status; a plant that stands somewhere again stays. A location of another account violates the composite
 * foreign key (`location_unknown`, nothing written); a foreign plant is invisible to the row rule (P-04). Answers the
 * IDs that got the location.
 */
export async function reattachLocations(
  pool: Pool,
  userId: string,
  locationId: string,
  specimenIds: readonly string[],
): Promise<readonly string[] | "location_unknown"> {
  try {
    const r = await withAccount(pool, userId, (c) =>
      c.query<{ id: string }>(
        `update specimen set location_id = $1 where id = any($2::uuid[]) and location_id is null returning id`,
        [locationId, specimenIds],
      ),
    );
    return r.rows.map((x) => x.id);
  } catch (e) {
    if (pgError(e).code === FOREIGN_KEY && pgError(e).constraint === "specimen_location")
      return "location_unknown";
    throw e;
  }
}
