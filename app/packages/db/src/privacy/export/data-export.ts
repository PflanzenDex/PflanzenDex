import type { Pool, PoolClient } from "pg";
import { contributedRows } from "../../catalog/index.ts";
import { withLongAccount } from "../../kernel/index.ts";
import {
  accountTables,
  OWNER_COLUMNS,
  PHOTO_COLUMNS,
  quoted,
  SECRET_COLUMNS,
  type AccountTable,
} from "./tables.ts";

// Same shape as the interface in `core` (structurally equal; `db` does not import `core`).
export type ExportRow = Readonly<Record<string, unknown>>;
export interface PhotoRef {
  readonly table: string;
  readonly column: string;
  readonly name: string;
}
export interface AccountDataSnapshot {
  readonly tables: Readonly<Record<string, readonly ExportRow[]>>;
  readonly photos: readonly PhotoRef[];
}

/**
 * The columns of every public table the current role may read, in one statement. The export selects them by name: a
 * row-wide read (`to_jsonb(t)`) needs a grant on the whole table, and the application role has none on `review_decision`
 * (migration 0010 hides `decided_by` from it). Information_schema lists only the columns the role can read.
 */
async function readableColumns(c: PoolClient): Promise<Map<string, string[]>> {
  const r = await c.query<{ table: string; name: string }>(
    `select table_name as table, column_name as name from information_schema.columns
      where table_schema = 'public' order by table_name, ordinal_position`,
  );
  const byTable = new Map<string, string[]>();
  for (const z of r.rows) byTable.set(z.table, [...(byTable.get(z.table) ?? []), z.name]);
  return byTable;
}

/**
 * Rows come out in a fixed order (their JSON text), so the same data always gives the same file (US-ACC-04). `columns`
 * are the readable columns of the table; the secret ones are left out here.
 */
async function ownRows(
  c: PoolClient,
  t: AccountTable,
  accountId: string,
  readable: readonly string[],
): Promise<ExportRow[]> {
  const secret = SECRET_COLUMNS[t.name] ?? [];
  const columns = readable.filter((name) => !secret.includes(name));
  const r = await c.query<{ row: ExportRow }>(
    `select to_jsonb(s) as row
       from (select ${columns.map(quoted).join(", ")} from ${quoted(t.name)} t where ${quoted(t.id)} = $1) s
      order by to_jsonb(s)::text`,
    [accountId],
  );
  return r.rows.map((z) => z.row);
}

function photosOf(tables: Record<string, readonly ExportRow[]>): PhotoRef[] {
  return PHOTO_COLUMNS.flatMap(({ table, column }) =>
    (tables[table] ?? []).flatMap((row) => {
      const name = row[column];
      return typeof name === "string" && name !== "" ? [{ table, column, name }] : [];
    }),
  );
}

/**
 * Reads everything the account owns, in one transaction as the account itself, so the row rules decide what is
 * visible (P-04). The tables come from the catalog (see `tables.ts`): none can be forgotten. The reads never write.
 */
export class AccountDataPostgres {
  constructor(private readonly pool: Pool) {}

  /** `null` when the account does not exist. */
  async read(accountId: string): Promise<AccountDataSnapshot | null> {
    return withLongAccount(this.pool, accountId, async (c) => {
      const readable = await readableColumns(c);
      const tables: Record<string, readonly ExportRow[]> = {};
      const owned = Object.entries(OWNER_COLUMNS).map(([name, id]) => ({ name, id }));
      for (const t of [...(await accountTables(c)), ...owned])
        tables[t.name] = await ownRows(c, t, accountId, readable.get(t.name) ?? []);
      if ((tables["account"] ?? []).length === 0) return null;
      Object.assign(tables, await contributedRows(c, accountId));
      return { tables, photos: photosOf(tables) };
    });
  }
}
