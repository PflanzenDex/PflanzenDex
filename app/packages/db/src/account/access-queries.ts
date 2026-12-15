import type { PoolClient } from "pg";

// Same shapes as the interfaces in `core` (structurally equal; `db` does not import `core`).
export type InvitationStatus = "open" | "redeemed" | "withdrawn" | "expired";
export interface InvitationRecord {
  readonly id: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly redeemedAt: string | null;
  readonly withdrawnAt: string | null;
  readonly status: InvitationStatus;
}
export interface OperatorCostFigure {
  readonly amountCents: number;
  readonly currency: string;
  readonly month: string;
}

/** UTC instants as ISO strings, independent of the session time zone of the connection. */
export const INSTANT = (column: string) =>
  `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

const INVITATION_COLUMNS = `id, ${INSTANT("created_at")} as "createdAt", ${INSTANT("expires_at")} as "expiresAt",
  ${INSTANT("redeemed_at")} as "redeemedAt", ${INSTANT("withdrawn_at")} as "withdrawnAt", status`;

/** One page of the invitations, newest first; the database checks the bounds and the operator role. */
export async function invitationPage(
  c: PoolClient,
  offset: number,
  limit: number,
): Promise<InvitationRecord[]> {
  const r = await c.query<InvitationRecord>(
    `select ${INVITATION_COLUMNS} from list_invitations_page($1, $2)`,
    [offset, limit],
  );
  return r.rows;
}

/** All invitations, for the paging; a count only (bigint arrives as text, far inside the safe integer range). */
export async function invitationTotal(c: PoolClient): Promise<number> {
  const r = await c.query<{ total: string }>("select invitation_total() as total");
  return Number(r.rows[0]?.total ?? 0);
}

export interface CostRow {
  readonly amountCents: string | null;
  readonly currency: string | null;
  readonly month: string | null;
}

/** The figure of a row, `null` while none was entered (the three columns are null together). */
export function costFigure(row: CostRow | undefined): OperatorCostFigure | null {
  if (!row || row.amountCents === null || row.currency === null || row.month === null) return null;
  // bigint arrives as text; the column is limited to 100,000,000, far inside the safe integer range.
  return { amountCents: Number(row.amountCents), currency: row.currency, month: row.month };
}
