import type { Pool, PoolClient } from "pg";
import { UNIQUE, FOREIGN_KEY, errorCode } from "./light-zones.ts";
import { withAccount } from "../kernel/index.ts";

// The shapes are the types of `core` (type-only import through its public entry, AB-2).
import type { LightLocation, LocationValues } from "@pflanzendex/core";
export type { LightLocation, LocationValues };
export interface ZoneUser {
  readonly kind: "location" | "specimen" | "species";
  readonly id: string;
  readonly name: string;
}

const COLUMNS = `id, name, light_zone_id as "lightZoneId", kind`;

/**
 * A step that runs inside the delete transaction of a location, before the row goes (US-LIC-05): another module
 * lets go of what it keeps at the location, for example the archived plants. It answers who it released. A refused
 * delete undoes it with the rest of the transaction.
 */
export type LocationRelease = (c: PoolClient, locationId: string) => Promise<readonly ZoneUser[]>;

/**
 * Adapter for locations. The composite foreign key (account_id, light_zone_id) prevents a location from pointing
 * to the zone of another account (the foreign key test also sees rows that the row rule hides).
 */
export class LocationPostgres {
  constructor(
    private readonly pool: Pool,
    private readonly releases: readonly LocationRelease[] = [],
  ) {}

  async list(userId: string): Promise<readonly LightLocation[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<LightLocation>(`select ${COLUMNS} from location order by lower(name)`),
    );
    return r.rows;
  }

  async create(
    userId: string,
    w: LocationValues,
  ): Promise<LightLocation | "name_taken" | "zone_unknown"> {
    try {
      const r = await withAccount(this.pool, userId, (c) =>
        c.query<LightLocation>(
          `insert into location (account_id, name, light_zone_id, kind) values ($1, $2, $3, $4) returning ${COLUMNS}`,
          [userId, w.name, w.lightZoneId, w.kind],
        ),
      );
      return r.rows[0] as LightLocation;
    } catch (e) {
      return this.translate(e);
    }
  }

  async update(
    userId: string,
    id: string,
    w: Partial<LocationValues>,
  ): Promise<LightLocation | "name_taken" | "not_found" | "zone_unknown"> {
    try {
      const r = await withAccount(this.pool, userId, (c) =>
        c.query<LightLocation>(
          `update location set name = coalesce($2, name), kind = coalesce($3, kind),
                  light_zone_id = case when $4 then $5::uuid else light_zone_id end
           where id = $1 returning ${COLUMNS}`,
          [id, w.name, w.kind, w.lightZoneId !== undefined, w.lightZoneId],
        ),
      );
      return r.rows[0] ?? "not_found";
    } catch (e) {
      return this.translate(e);
    }
  }

  /**
   * Deletes a location unless something points to it (P-10). Active plants and care profiles are protected by their
   * foreign keys; other modules report their usage through the port `LocationUsage` before this runs. The releases
   * (`LocationRelease`, the archived plants) run first in the same transaction: a foreign key that refuses the delete
   * undoes them, so a refused delete changes nothing. A location of another account is not found, nothing is released.
   */
  async remove(
    userId: string,
    id: string,
  ): Promise<{ readonly released: readonly ZoneUser[] } | "not_found" | "in_use"> {
    try {
      return await withAccount(this.pool, userId, async (c) => {
        const released: ZoneUser[] = [];
        for (const release of this.releases) released.push(...(await release(c, id)));
        const gone = await c.query("delete from location where id = $1", [id]);
        return gone.rowCount === 1 ? { released } : ("not_found" as const);
      });
    } catch (e) {
      if (errorCode(e) === FOREIGN_KEY) return "in_use";
      throw e;
    }
  }

  private translate(e: unknown): "name_taken" | "zone_unknown" {
    if (errorCode(e) === UNIQUE) return "name_taken";
    if (errorCode(e) === FOREIGN_KEY) return "zone_unknown";
    throw e;
  }

  /** Usage source for "delete zone" (port ZoneUsage in core): the locations of the zone. */
  async user(userId: string, lightZoneId: string): Promise<readonly ZoneUser[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<ZoneUser>(
        `select 'location' as kind, id, name from location where light_zone_id = $1 order by lower(name)`,
        [lightZoneId],
      ),
    );
    return r.rows;
  }
}
