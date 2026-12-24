import type { Pool } from "pg";
import { withAccount } from "./tenant.ts";
import type { TenantsTableName } from "./schema.ts";

// An append-only table: the application role reads its own rows and cannot write any row (a decision log, written by a
// security definer function only, DM-BES-10). The generic tenant test (isolation.ts) cannot insert such a table's example
// rows as the application role, so it inserts them as the superuser observer and proves the rest of the rule here: no
// read of a foreign row, and no write of any row, own or foreign. The write path is tested with its function.

const q = (name: string) => `"${name.replaceAll('"', '""')}"`;

/**
 * Whether the application role may insert, update or delete rows of the table (`false` for an append-only table).
 * INSERT and UPDATE count when granted on the whole table or on its columns (a column grant lets the role write
 * rows too, as the review list does, US-ACC-04); DELETE has no column form.
 */
export async function appRoleWrites(pool: Pool, table: string): Promise<boolean> {
  const r = await pool.query<{ writes: boolean }>(
    `select (
       has_table_privilege('pflanzendex_app', $1, 'INSERT') or has_any_column_privilege('pflanzendex_app', $1, 'INSERT')
     ) and (
       has_table_privilege('pflanzendex_app', $1, 'UPDATE') or has_any_column_privilege('pflanzendex_app', $1, 'UPDATE')
     ) and has_table_privilege('pflanzendex_app', $1, 'DELETE') as writes`,
    [table],
  );
  return r.rows[0]?.writes === true;
}

/** As `attacker` on an append-only table: reads own rows only, writes nothing; the victim's row stays. */
export async function attackAppendOnly(
  { pool, observer }: { readonly pool: Pool; readonly observer: Pool },
  t: TenantsTableName,
  attacker: string,
  victim: string,
): Promise<string[]> {
  const k = q(t.id);
  const read = await withAccount(pool, attacker, (c) => c.query(`select ${k} from ${q(t.name)}`));
  const writes: Array<[string, unknown[]]> = [
    [`update ${q(t.name)} set ${k} = ${k}`, []],
    [`update ${q(t.name)} set ${k} = $1`, [victim]],
    [`delete from ${q(t.name)}`, []],
  ];
  // A write the database refuses changes nothing: its error counts as zero rows.
  const written: Array<[string, number]> = [];
  for (const [sql, params] of writes) {
    const rows = await withAccount(pool, attacker, (c) => c.query(sql, params)).then(
      (r) => Number(r.rowCount),
      () => 0,
    );
    written.push([sql, rows]);
  }
  const left = await observer.query<{ n: number }>(
    `select count(*)::int as n from ${q(t.name)} where ${k} = $1`,
    [victim],
  );
  // Each rule is a flag and its message; the problems are the flags that are set.
  const rules: Array<[boolean, string]> = [
    [read.rows.some((z) => z[t.id] !== attacker), "reads rows of a foreign account"],
    ...written.map(([sql, rows]): [boolean, string] => [
      rows > 0,
      `writes a row of an append-only table: ${sql}`,
    ]),
    [left.rows[0]?.n !== 1, "changed or deleted a row of the foreign account"],
  ];
  return rules.filter(([failed]) => failed).map(([, message]) => message);
}
