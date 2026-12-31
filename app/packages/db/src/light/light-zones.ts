import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";

// The shapes are the types of `core` (type-only import through its public entry, AB-2).
import type { LightZone, ZoneValues } from "@pflanzendex/core";
export type { LightZone, ZoneValues };

const COLUMNS = `id, name, lux_ceiling as "luxCeiling", ppfd, sort_order as "sortOrder", daylight`;
/** PostgreSQL error codes: unique violation, foreign key violation. */
export const UNIQUE = "23505";
export const FOREIGN_KEY = "23503";

export const errorCode = (e: unknown): string | undefined => (e as { code?: string }).code;

/** Adapter for light zones; every call runs as the caller's account under the row rules (P-04). */
export class ZonePostgres {
  constructor(private readonly pool: Pool) {}

  async list(userId: string): Promise<readonly LightZone[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<LightZone>(`select ${COLUMNS} from light_zone order by sort_order, lower(name)`),
    );
    return r.rows;
  }

  async create(userId: string, w: ZoneValues): Promise<LightZone | "name_taken"> {
    try {
      const r = await withAccount(this.pool, userId, (c) =>
        c.query<LightZone>(
          `insert into light_zone (account_id, name, lux_ceiling, ppfd, sort_order, daylight)
           values ($1, $2, $3, $4, coalesce($5, (select least(coalesce(max(sort_order), 0) + 1, 999) from light_zone)), $6)
           returning ${COLUMNS}`,
          [userId, w.name, w.luxCeiling, w.ppfd, w.sortOrder, w.daylight],
        ),
      );
      return r.rows[0] as LightZone;
    } catch (e) {
      if (errorCode(e) === UNIQUE) return "name_taken";
      throw e;
    }
  }

  async update(
    userId: string,
    id: string,
    w: Partial<ZoneValues>,
  ): Promise<LightZone | "name_taken" | "not_found"> {
    try {
      const r = await withAccount(this.pool, userId, (c) =>
        c.query<LightZone>(
          `update light_zone set name = coalesce($2, name), lux_ceiling = coalesce($3, lux_ceiling),
                  ppfd = case when $4 then $5 else ppfd end, sort_order = coalesce($6, sort_order),
                  daylight = coalesce($7, daylight)
           where id = $1 returning ${COLUMNS}`,
          [id, w.name, w.luxCeiling, w.ppfd !== undefined, w.ppfd, w.sortOrder, w.daylight],
        ),
      );
      return r.rows[0] ?? "not_found";
    } catch (e) {
      if (errorCode(e) === UNIQUE) return "name_taken";
      throw e;
    }
  }

  /** The foreign key of `location` is the fallback in case a usage arose between check and delete. */
  async remove(userId: string, id: string): Promise<"deleted" | "not_found" | "in_use"> {
    try {
      const r = await withAccount(this.pool, userId, (c) =>
        c.query("delete from light_zone where id = $1", [id]),
      );
      return r.rowCount === 1 ? "deleted" : "not_found";
    } catch (e) {
      if (errorCode(e) === FOREIGN_KEY) return "in_use";
      throw e;
    }
  }
}
