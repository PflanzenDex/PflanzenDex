import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";
import { COLUMNS, FOREIGN_KEY, UNIQUE_VIOLATION } from "./measurement-sql.ts";
import type { MeasurementRow } from "./measurements.ts";

// Correction, deletion and restore of a measurement (US-WAC-08). Every statement runs as the account of the caller under
// the row rules (P-04); a foreign measurement is hidden, so it is never changed and never shown.

/** Sets date and value; `null` if the measurement is gone or not the account's (nothing written, P-04). */
export async function correctMeasurement(
  pool: Pool,
  userId: string,
  measurementId: string,
  change: { readonly date: string; readonly value: number },
): Promise<MeasurementRow | null> {
  const r = await withAccount(pool, userId, (c) =>
    c.query<MeasurementRow>(
      `update measurement set date = $2, value = $3 where id = $1 returning ${COLUMNS}`,
      [measurementId, change.date, change.value],
    ),
  );
  return r.rows[0] ?? null;
}

/** Deletes the measurement and returns the row it had (the snapshot of `measurement.delete`); `null` if not found. */
export async function removeMeasurement(
  pool: Pool,
  userId: string,
  measurementId: string,
): Promise<MeasurementRow | null> {
  const r = await withAccount(pool, userId, (c) =>
    c.query<MeasurementRow>(`delete from measurement where id = $1 returning ${COLUMNS}`, [
      measurementId,
    ]),
  );
  return r.rows[0] ?? null;
}

/**
 * Writes the row again with its id and values (US-WAC-08). One statement: all or nothing. `"id_taken"` when the id
 * exists, of any account (the primary key is global, the row rules do not hide it from the check); `"specimen_unknown"`
 * when the specimen is not the account's (the composite key, as in `create`).
 */
export async function restoreMeasurement(
  pool: Pool,
  userId: string,
  row: MeasurementRow,
): Promise<MeasurementRow | "specimen_unknown" | "id_taken"> {
  try {
    const r = await withAccount(pool, userId, (c) =>
      c.query<MeasurementRow>(
        `insert into measurement (id, account_id, specimen_id, date, value, quality, note, rated_by, photo)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning ${COLUMNS}`,
        [
          row.id,
          userId,
          row.specimenId,
          row.date,
          row.value,
          row.quality,
          row.note,
          row.ratedBy,
          row.photo,
        ],
      ),
    );
    return r.rows[0] as MeasurementRow;
  } catch (e) {
    const f = e as { code?: string; constraint?: string };
    if (f.code === FOREIGN_KEY && f.constraint === "measurement_specimen")
      return "specimen_unknown";
    if (f.code === UNIQUE_VIOLATION && f.constraint === "measurement_pkey") return "id_taken";
    throw e;
  }
}
