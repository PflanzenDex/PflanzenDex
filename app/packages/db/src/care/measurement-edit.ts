import type { Pool, PoolClient } from "pg";
import { withAccount } from "../kernel/index.ts";
import { COLUMNS, FOREIGN_KEY, UNIQUE_VIOLATION } from "./measurement-sql.ts";
import type { MeasurementRow, RestoreRefusal, RestoreValues } from "./measurement-types.ts";

// Correction, deletion, restore and purge of a measurement (US-WAC-08). Every statement runs as the account of the caller
// under the row rules (P-04); a foreign measurement is hidden, so it is never changed, never shown and never restored.
// A deleted measurement keeps a row in `measurement_deleted` (photo name, first-created time) until the purge.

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

/**
 * Deletes the measurement and keeps it as a deleted row at `deletedAt` (US-WAC-08), in one statement: the row leaves
 * `measurement` and enters `measurement_deleted` with its photo name and first-created time. Returns the row it had
 * (the snapshot of `measurement.delete`); `null` if not found.
 */
export async function removeMeasurement(
  pool: Pool,
  userId: string,
  measurementId: string,
  deletedAt: Date,
): Promise<MeasurementRow | null> {
  const r = await withAccount(pool, userId, (c) =>
    c.query<MeasurementRow>(
      `with gone as (delete from measurement where id = $1 returning *),
       kept as (insert into measurement_deleted (id, account_id, specimen_id, created_at, photo, deleted_at)
         select id, account_id, specimen_id, created_at, photo, $2::timestamptz from gone)
       select ${COLUMNS} from gone`,
      [measurementId, deletedAt],
    ),
  );
  return r.rows[0] ?? null;
}

/** Thrown inside the transaction of a restore without a deleted row: the probe insert is rolled back, nothing is kept. */
const NOT_DELETED = new Error("measurement is not a deleted row of the account");

/**
 * Writes a deleted row back (US-WAC-08). The photo name and the first-created time come from its tombstone, which is
 * read under a row lock and must belong to the same specimen. Without one, a probe insert tells the answer apart: an
 * id that exists (of any account) is `"id_taken"`, a specimen that is not the account's is `"specimen_unknown"`, and
 * anything else is `"not_found"` (nothing is written in the refusals, P-04). One transaction: all or nothing.
 */
export async function restoreMeasurement(
  pool: Pool,
  userId: string,
  values: RestoreValues,
): Promise<MeasurementRow | RestoreRefusal> {
  try {
    return await withAccount(pool, userId, async (c) => {
      const tomb = await c.query<{ photo: string | null; created_at: Date }>(
        "select photo, created_at from measurement_deleted where id = $1 and specimen_id = $2 for update",
        [values.id, values.specimenId],
      );
      const deleted = tomb.rows[0];
      if (!deleted) {
        await insertValues(c, userId, values, NO_TOMBSTONE);
        throw NOT_DELETED;
      }
      const r = await insertValues(c, userId, values, deleted);
      await c.query("delete from measurement_deleted where id = $1", [values.id]);
      return r;
    });
  } catch (e) {
    if (e === NOT_DELETED) return "not_found";
    const f = e as { code?: string; constraint?: string };
    if (f.code === FOREIGN_KEY && f.constraint === "measurement_specimen")
      return "specimen_unknown";
    if (f.code === UNIQUE_VIOLATION && f.constraint === "measurement_pkey") return "id_taken";
    throw e;
  }
}

/** What a restored row takes over from its tombstone: the photo name and the first-created time (US-WAC-08). */
interface Tombstone {
  readonly photo: string | null;
  readonly created_at: Date | null;
}
/** The probe takes neither: no photo, and the default creation time (the probe writes nothing that stays). */
const NO_TOMBSTONE: Tombstone = { photo: null, created_at: null };

/** The insert of a restored row. */
async function insertValues(
  c: PoolClient,
  userId: string,
  v: RestoreValues,
  t: Tombstone,
): Promise<MeasurementRow> {
  const r = await c.query<MeasurementRow>(
    `insert into measurement (id, account_id, specimen_id, date, value, quality, note, rated_by, photo, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, coalesce($10::timestamptz, now())) returning ${COLUMNS}`,
    [
      v.id,
      userId,
      v.specimenId,
      v.date,
      v.value,
      v.quality,
      v.note,
      v.ratedBy,
      t.photo,
      t.created_at,
    ],
  );
  return r.rows[0] as MeasurementRow;
}

/** The deleted row a purge drops: its id and the deletion time the purge job was ordered for (US-WAC-08). */
export interface PurgeTarget {
  readonly id: string;
  readonly deletedAt: Date;
}

/**
 * Drops a deleted row for good (US-WAC-08, the purge job). The photo removal runs first inside the transaction: if it
 * throws, the row stays and the job retries. `false` if the account has no deleted row with that id and deletion time
 * (restored or deleted again since the order), nothing is written then.
 */
export async function purgeMeasurement(
  pool: Pool,
  userId: string,
  target: PurgeTarget,
  removePhoto: (photo: string) => Promise<void>,
): Promise<boolean> {
  return withAccount(pool, userId, async (c) => {
    const r = await c.query<{ photo: string | null }>(
      "select photo from measurement_deleted where id = $1 and deleted_at = $2::timestamptz for update",
      [target.id, target.deletedAt],
    );
    const row = r.rows[0];
    if (!row) return false;
    if (row.photo) await removePhoto(row.photo);
    await c.query("delete from measurement_deleted where id = $1", [target.id]);
    return true;
  });
}
