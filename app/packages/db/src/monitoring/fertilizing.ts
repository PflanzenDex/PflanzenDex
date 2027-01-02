import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";
import { latestDates } from "./latest-dates.ts";

// Same shape as the interface in `core` (structurally equal; `db` does not import `core`).
export interface FertilizingEntryRow {
  readonly specimenId: string;
  readonly date: string;
}

/**
 * Adapter for the fertilizing log (US-MON-09); every call runs as the account of the caller under the row rules (P-04).
 * The specimen hangs on the own account through the composite foreign key (account_id, specimen_id). Dates are local
 * calendar dates and come back as text (NFR-08).
 */
export class FertilizingPostgres {
  constructor(private readonly pool: Pool) {}

  /** The latest fertilizing date per specimen; foreign and never-fertilized specimens are absent. */
  async lastFertilized(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    return latestDates(
      this.pool,
      userId,
      `select specimen_id as "specimenId", to_char(max(fertilized_on), 'YYYY-MM-DD') as date
         from fertilizing_log
        where specimen_id = any($1::uuid[])
        group by specimen_id`,
      specimenIds,
    );
  }

  /**
   * One transaction; the unique day makes a repeat write nothing. Returns how many entries are new and their specimens
   * (US-BES-20): `returning` names only the rows that were inserted.
   */
  async record(
    userId: string,
    entries: readonly FertilizingEntryRow[],
  ): Promise<{ readonly created: number; readonly createdSpecimenIds: readonly string[] }> {
    if (entries.length === 0) return { created: 0, createdSpecimenIds: [] };
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ specimenId: string }>(
        `insert into fertilizing_log (account_id, specimen_id, fertilized_on)
         select $1, specimen_id, fertilized_on
         from unnest($2::uuid[], $3::date[]) as t(specimen_id, fertilized_on)
         on conflict (account_id, specimen_id, fertilized_on) do nothing
         returning specimen_id as "specimenId"`,
        [userId, entries.map((e) => e.specimenId), entries.map((e) => e.date)],
      ),
    );
    const createdSpecimenIds = r.rows.map((row) => row.specimenId);
    return { created: createdSpecimenIds.length, createdSpecimenIds };
  }

  /**
   * Removes the entries of the given days in one statement (US-BES-20, the undo of "Gedüngt"); a day without an entry
   * removes nothing. Foreign specimens match nothing (row rules, P-04).
   */
  async unrecord(
    userId: string,
    entries: readonly FertilizingEntryRow[],
  ): Promise<{ readonly removed: number }> {
    if (entries.length === 0) return { removed: 0 };
    const removed = await withAccount(this.pool, userId, async (c) => {
      const deleted = await c.query(
        `delete from fertilizing_log f
          using unnest($2::uuid[], $3::date[]) as t(specimen_id, fertilized_on)
          where f.account_id = $1 and f.specimen_id = t.specimen_id
            and f.fertilized_on = t.fertilized_on`,
        [userId, entries.map((e) => e.specimenId), entries.map((e) => e.date)],
      );
      return deleted.rowCount ?? 0;
    });
    return { removed };
  }
}
