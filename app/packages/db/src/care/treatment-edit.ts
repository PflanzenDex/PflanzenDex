import type { Pool, PoolClient } from "pg";
import { withAccount } from "../kernel/index.ts";
import { COLUMNS } from "./treatment-sql.ts";
import type { TreatmentRow } from "@pflanzendex/core";

// Moving and deleting one open treatment (US-BEH-01). Every statement runs as the account of the caller under the row
// rules (P-04). The write is the check (`not done`), so a tick-off in between is never overwritten; a foreign treatment
// is hidden and looks unknown.

/** Moves the date of one open treatment; `done` or `unknown` if there was nothing to move. */
export async function rescheduleTreatment(
  pool: Pool,
  userId: string,
  id: string,
  dueAt: string,
): Promise<TreatmentRow | "unknown" | "done"> {
  return withAccount(pool, userId, async (c) => {
    const moved = await c.query<TreatmentRow>(
      `update treatment set due_at = $2 where id = $1 and not done returning ${COLUMNS}`,
      [id, dueAt],
    );
    return moved.rows[0] ?? doneOrUnknown(c, id);
  });
}

/** Deletes one open treatment; the other dates of its course stay. */
export async function removeTreatment(
  pool: Pool,
  userId: string,
  id: string,
): Promise<"removed" | "unknown" | "done"> {
  return withAccount(pool, userId, async (c) => {
    const gone = await c.query(`delete from treatment where id = $1 and not done`, [id]);
    return gone.rowCount === 1 ? "removed" : doneOrUnknown(c, id);
  });
}

/** Why no open row was written: it is ticked off, or the account has no treatment with this ID. */
async function doneOrUnknown(c: PoolClient, id: string): Promise<"unknown" | "done"> {
  const r = await c.query(`select 1 from treatment where id = $1`, [id]);
  return r.rowCount === 1 ? "done" : "unknown";
}
