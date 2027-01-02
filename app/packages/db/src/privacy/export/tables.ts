import type { Pool, PoolClient } from "pg";
import { tenantsTables } from "../../kernel/index.ts";

// Which tables hold personal data of an account, and what happens to each in the export and the deletion
// (US-ACC-04, P-04, P-10). The list of tables is read from the catalog, not maintained by hand: a new table with an
// `account_id` is exported (and removed on deletion) without anybody remembering it. Only the exceptions below are
// written down, each with its reason, and `tables.test.ts` fails for every table that is neither a tenant table nor
// listed here.

/** Tables without personal data of the account, or closed to the application role: neither exported nor listed. */
export const NOT_EXPORTED: Record<string, string> = {
  schema_migrations: "Bookkeeping of the migration tool, no user data",
  idempotency: "Technical keys that make a repeated request harmless; no content of its own",
  job: "Background job queue; payloads carry ids, never copies of user data (P-05)",
  taxon: "Shared taxonomy cache of the Pokedex catalog, no account",
  taxon_image: "Shared catalog pictures with Commons file page, license and author, no account",
  taxon_attribute: "Shared researched species attributes with source and license, no account",
  catalog_source_snapshot: "Shared raw answers of the open sources per species, no account",
  catalog_field_provenance: "Shared origin of the catalog values, no account",
  catalog_seed_history:
    "Applied catalog seed files of the installation, no account (written by the seed runner)",
  catalog_merge: "Which shared catalog entry went into which (US-VAR-03), no account",
  account_role: "Role assignment of the installation operator, not the keeper's data",
  account_feature: "Opening of function groups by the installation operator, not the keeper's data",
  invitation: "Invitation codes of the installation (hashes only), not the keeper's data",
  access_setting: "One row for the whole installation",
  operator_cost: "One row for the whole installation",
  deletion_log: "Anonymous record of finished deletions (no account), kept for the operator",
  friend_code:
    "Single-use friend codes (hash only, closed to the application role); the friendship is exported",
  swap_notice_push:
    "Day of the last swap push per requester, kept for the daily cap (US-SOZ-12); it names another account, which must not leave (P-05), and has no content of its own",
};

/**
 * Columns that are credentials or access tokens, or that name another person, never exported even though the row is
 * (P-05). `decided_by` is the operator who took a decision (US-BES-10) or the reviewer who decided a correction
 * (US-BES-16); `reviewed_by` and `reviewer_id` name the reviewer who decided a catalog case (US-ACC-04, issue 2914).
 * The creator reads the rows by the tenant rule.
 */
export const SECRET_COLUMNS: Record<string, readonly string[]> = {
  delivery_channel: ["endpoint", "p256dh", "auth"],
  review_decision: ["decided_by"],
  review_case: ["reviewed_by", "reviewer_id"],
  catalog_correction: ["decided_by"],
};

/** Columns that hold the name of a stored photo, as `<account id>/<name>` in the object store (US-WAC-06). */
export const PHOTO_COLUMNS: readonly { table: string; column: string }[] = [
  { table: "measurement", column: "photo" },
  { table: "measurement_deleted", column: "photo" },
  { table: "variegation_event", column: "photo" },
  { table: "wish", column: "image_object" },
];

/**
 * Tables that hold shared rows next to rows of one account, so the owner column is not `account_id`: the export takes
 * the account's own rows through this column. Their deletion follows the account (`on delete cascade`).
 */
export const OWNER_COLUMNS: Readonly<Record<string, string>> = {
  substrate_component: "owner_account_id",
};

type Query = Pool | PoolClient;
export type AccountTable = Awaited<ReturnType<typeof tenantsTables>>[number];

/** Quotes an identifier that came from the catalog. */
export const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** All exported tables: those of the schema `public` that assign their rows to an account (`account_id`, `account.id`). */
export async function accountTables(db: Query): Promise<AccountTable[]> {
  return (await tenantsTables(db)).filter((t) => !(t.name in NOT_EXPORTED));
}

/** Every table of the schema `public`, for the check that none is forgotten. */
export async function allTableNames(db: Query): Promise<string[]> {
  const r = await db.query<{ name: string }>(
    `select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`,
  );
  return r.rows.map((z) => z.name);
}
