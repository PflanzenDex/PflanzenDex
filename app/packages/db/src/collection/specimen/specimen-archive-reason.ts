import type { Pool } from "pg";
import { withAccount } from "../../kernel/index.ts";
import { COLUMNS, type SpecimenRow } from "../specimen-shared.ts";

/**
 * Adapter of the port `ArchiveReasonStore` of `core` (US-BES-07, issue 1977), as the account of the caller under the row
 * rules (P-04). One statement: only `archived_reason` of an archived specimen changes, `null` clears it ("unknown", P-08);
 * status, date and history stay. A specimen that is not archived is `not_archived`, a foreign one is invisible to the row rule
 * and looks like an unknown one (`not_found`). The same value again writes the same value: the call is idempotent.
 */
export class ArchiveReasonPostgres {
  constructor(private readonly pool: Pool) {}

  async setArchivedReason(
    userId: string,
    id: string,
    reason: string | null,
  ): Promise<SpecimenRow | "not_found" | "not_archived"> {
    return withAccount(this.pool, userId, async (c) => {
      const r = await c.query<SpecimenRow>(
        `update specimen set archived_reason = $2 where id = $1 and status = 'archived' returning ${COLUMNS}`,
        [id, reason],
      );
      if (r.rows[0]) return r.rows[0];
      const there = await c.query("select 1 from specimen where id = $1", [id]);
      return there.rowCount ? "not_archived" : "not_found";
    });
  }
}
