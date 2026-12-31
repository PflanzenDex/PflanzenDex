import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";
import { readGrouped } from "./group-rows.ts";
import { COLUMNS, FOREIGN_KEY } from "./measurement-sql.ts";
import {
  correctMeasurement,
  purgeMeasurement,
  removeMeasurement,
  restoreMeasurement,
} from "./measurement-edit.ts";

import type {
  MeasurementRow,
  MeasurementValues,
  RestoreRefusal,
  RestoreValues,
} from "./measurement-types.ts";

export * from "./measurement-types.ts";

/**
 * Adapter for measurements; every call runs as the account of the caller under the row rules (P-04). The specimen hangs
 * on the own account through the composite foreign key (account_id, specimen_id): the specimen of another account is
 * unknown to the database, even if someone guesses its ID.
 */
export class MeasurementsPostgres {
  constructor(private readonly pool: Pool) {}

  /** Newest first: by date, with the same date the one recorded last. */
  async list(userId: string, specimenId: string): Promise<readonly MeasurementRow[]> {
    return (await this.listMany(userId, [specimenId])).get(specimenId) ?? [];
  }

  /**
   * The measurements of several specimens in one statement (NFR-12). Per specimen the order is the one of `list`: the
   * statement sorts by the same keys, and grouping keeps that order. Foreign IDs return nothing (P-04); no IDs, no query.
   */
  async listMany(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly MeasurementRow[]>> {
    return readGrouped<MeasurementRow>(
      this.pool,
      userId,
      specimenIds,
      `select ${COLUMNS} from measurement where specimen_id = any($1)
       order by date desc, created_at desc, id`,
    );
  }

  /**
   * The latest measurement per specimen (date, with the same date the one recorded last); one query for all IDs.
   * Foreign IDs return nothing: the row rules of the account hide them (P-04).
   */
  async lastFor(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, MeasurementRow>> {
    if (specimenIds.length === 0) return new Map();
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<MeasurementRow>(
        `select distinct on (specimen_id) ${COLUMNS} from measurement where specimen_id = any($1)
         order by specimen_id, date desc, created_at desc, id`,
        [specimenIds],
      ),
    );
    return new Map(r.rows.map((z) => [z.specimenId, z]));
  }

  /** The IDs of the specimens of the account that have a measurement, distinct, as one aggregate (US-BES-06 summary). Archived ones are included: the caller checks activity. */
  async measuredSpecimenIds(userId: string): Promise<string[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ ids: string[] | null }>(
        `select array_agg(distinct specimen_id::text) as ids from measurement`,
      ),
    );
    return r.rows[0]?.ids ?? [];
  }

  /** The most recent measurement with a photo per specimen; foreign IDs return nothing (P-04). */
  async lastPhotoFor(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, { id: string; date: string; photo: string }>> {
    if (specimenIds.length === 0) return new Map();
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ specimenId: string; id: string; date: string; photo: string }>(
        `select distinct on (specimen_id) specimen_id as "specimenId", id, photo, to_char(date, 'YYYY-MM-DD') as date from measurement
         where specimen_id = any($1) and photo is not null
         order by specimen_id, date desc, created_at desc, id`,
        [specimenIds],
      ),
    );
    return new Map(r.rows.map((z) => [z.specimenId, { id: z.id, date: z.date, photo: z.photo }]));
  }

  /** The measurement of the specimen on that local date; with several the one recorded last (FR-WAC-07). */
  async findOnDate(
    userId: string,
    specimenId: string,
    date: string,
  ): Promise<MeasurementRow | null> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<MeasurementRow>(
        `select ${COLUMNS} from measurement where specimen_id = $1 and date = $2
         order by created_at desc, id limit 1`,
        [specimenId, date],
      ),
    );
    return r.rows[0] ?? null;
  }

  async get(userId: string, measurementId: string): Promise<MeasurementRow | null> {
    return (await this.getMany(userId, [measurementId]))[0] ?? null;
  }

  /** The measurements with these ids in one statement (NFR-12); a foreign or unknown id is missing (P-04). */
  async getMany(userId: string, ids: readonly string[]): Promise<readonly MeasurementRow[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<MeasurementRow>(`select ${COLUMNS} from measurement where id = any($1)`, [ids]),
    );
    return r.rows;
  }

  /** The row rules hide a foreign measurement: then nothing is updated and the answer is `false` (P-04). */
  async assess(
    userId: string,
    measurementId: string,
    rating: { quality: string; note: string | null; ratedBy: string },
  ): Promise<boolean> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query("update measurement set quality = $2, note = $3, rated_by = $4 where id = $1", [
        measurementId,
        rating.quality,
        rating.note,
        rating.ratedBy,
      ]),
    );
    return r.rowCount === 1;
  }

  /** The row rules hide a foreign measurement: then nothing is updated and the answer is `false` (P-04). */
  /** With `replace` false a photo that arrived meanwhile stays (US-KI-14). */
  async setPhoto(userId: string, id: string, photo: string, { replace } = { replace: true }) {
    const set =
      "update measurement set photo = $2 where id = $1 and (photo is null or $3::boolean)";
    const r = await withAccount(this.pool, userId, (c) => c.query(set, [id, photo, replace]));
    return r.rowCount === 1;
  }

  /** One statement: all or nothing. */
  async create(userId: string, w: MeasurementValues): Promise<MeasurementRow | "specimen_unknown"> {
    try {
      const r = await withAccount(this.pool, userId, (c) =>
        c.query<MeasurementRow>(
          `insert into measurement (account_id, specimen_id, date, value, quality, note, rated_by)
           values ($1, $2, $3, $4, $5, $6, $7) returning ${COLUMNS}`,
          [userId, w.specimenId, w.date, w.value, w.quality, w.note, w.ratedBy],
        ),
      );
      return r.rows[0] as MeasurementRow;
    } catch (e) {
      const f = e as { code?: string; constraint?: string };
      if (f.code === FOREIGN_KEY && f.constraint === "measurement_specimen")
        return "specimen_unknown";
      throw e;
    }
  }

  /** Sets date and value (US-WAC-08); `null` for a foreign or unknown measurement (P-04). */
  correct(
    userId: string,
    measurementId: string,
    change: { readonly date: string; readonly value: number },
  ): Promise<MeasurementRow | null> {
    return correctMeasurement(this.pool, userId, measurementId, change);
  }

  /** Deletes the measurement, keeps it as a deleted row and returns its row (US-WAC-08); `null` for a foreign one. */
  remove(userId: string, measurementId: string, deletedAt: Date): Promise<MeasurementRow | null> {
    return removeMeasurement(this.pool, userId, measurementId, deletedAt);
  }

  /** Writes a deleted row back with its id (US-WAC-08); see `restoreMeasurement`. */
  restore(userId: string, values: RestoreValues): Promise<MeasurementRow | RestoreRefusal> {
    return restoreMeasurement(this.pool, userId, values);
  }

  /** Drops a deleted row for good (US-WAC-08, the purge job); see `purgeMeasurement`. */
  purgeDeleted(
    userId: string,
    measurementId: string,
    deletedAt: Date,
    removePhoto: (photo: string) => Promise<void>,
  ): Promise<boolean> {
    return purgeMeasurement(this.pool, userId, { id: measurementId, deletedAt }, removePhoto);
  }
}
