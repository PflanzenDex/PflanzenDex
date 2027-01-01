import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFileDatabase, migrate, MIGRATIONS_DIRECTORY, openPool } from "../kernel/index.ts";

// US-KI-07, DM-KI-01, issue 3397, PF-023: a connection stored under its client id (before the fallback was removed) is renamed
// by migration 0057 to "Unbenannter KI-Client". The table forces row security and the migration owner has no BYPASSRLS, so the
// owner sees no connection before the file runs: a plain update would match no row and succeed silently. The file visits each
// account in its own context. This file seeds a scratch database with legacy rows as superuser (the seed writes data, it does
// not test the row rules), migrates it to the file before 0057, then runs the rest AS THE OWNER (the plain role of deploy) and
// reads the result as superuser.
const FIRST = "0057_"; // the migration under test; everything before it is the state the legacy rows are written for
const UNNAMED = "Unbenannter KI-Client";
const uid = (n: number) => `a3397000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANNA, BEN, CLEO] = [uid(1), uid(2), uid(3)];
const URL_CLIENT = "https://claude.ai/oauth/client";
const UUID_CLIENT = "6f1c2b8e-7d4a-4b3e-9c1f-0a2b3c4d5e6f";
const LONG_CLIENT = "c".repeat(150);
const REAL_CLIENT = "https://claude.ai/oauth/real";
const OTHER_CLIENT = "https://claude.ai/oauth/other";

/** The legacy rows: a client that had no name stored its id (in full or cut to 100 characters), a declared name stayed. */
const SEED = [
  {
    id: uid(21),
    account: ANNA,
    clientId: URL_CLIENT,
    name: URL_CLIENT,
    revoked: false,
    expect: UNNAMED,
  },
  {
    id: uid(22),
    account: ANNA,
    clientId: UUID_CLIENT,
    name: UUID_CLIENT,
    revoked: true,
    expect: UNNAMED,
  },
  {
    id: uid(23),
    account: BEN,
    clientId: LONG_CLIENT,
    name: "c".repeat(100),
    revoked: false,
    expect: UNNAMED,
  },
  {
    id: uid(24),
    account: BEN,
    clientId: REAL_CLIENT,
    name: "Claude",
    revoked: false,
    expect: "Claude",
  },
  {
    id: uid(25),
    account: CLEO,
    clientId: OTHER_CLIENT,
    name: "Claude Code",
    revoked: false,
    expect: "Claude Code",
  },
] as const;

interface Row {
  id: string;
  account_id: string;
  client_id: string;
  client_name: string;
  revoked_at: Date | null;
  [column: string]: unknown;
}

let file: Awaited<ReturnType<typeof createFileDatabase>> | undefined;
let owner: Pool; // the migration runner: the owner role of the scratch database, as in deploy
let fixture: Pool; // superuser of the scratch database: seeds it and reads what the owner's row rules hide
let applied: string[] = [];
let before: Row[] = [];
let ownerBefore = -1; // the rows the owner sees before the file runs (PF-023)
const madeDirs: string[] = [];

/** The legacy connections, written before 0057 (plain data; the rows of the table are not under test here). */
async function seedLegacyRows(db: Pool): Promise<void> {
  for (const id of [ANNA, BEN, CLEO]) await db.query("insert into account (id) values ($1)", [id]);
  for (const s of SEED)
    await db.query(
      `insert into ai_connection (id, account_id, client_id, client_name, rights, revoked_at)
       values ($1, $2, $3, $4, 'drafts', $5)`,
      [s.id, s.account, s.clientId, s.name, s.revoked ? new Date("2026-10-10T08:00:00Z") : null],
    );
}

const readRows = async (db: Pool): Promise<Row[]> =>
  (
    await db.query<Row>(
      "select id, account_id, client_id, client_name, revoked_at from ai_connection order by id",
    )
  ).rows;
const byId = (rows: Row[]) => Object.fromEntries(rows.map((r) => [r.id, r]));

beforeAll(async () => {
  file = await createFileDatabase("clientname");
  owner = openPool(file.ownerUrl);
  owner.on("error", () => undefined);
  fixture = openPool(file.fixtureUrl);
  const directory = mkdtempSync(join(tmpdir(), "client-name-"));
  madeDirs.push(directory);
  for (const f of readdirSync(MIGRATIONS_DIRECTORY).filter((name) => name < FIRST))
    copyFileSync(join(MIGRATIONS_DIRECTORY, f), join(directory, f));
  await migrate(owner, { directory });
  await seedLegacyRows(fixture);
  before = await readRows(fixture);
  ownerBefore = (await owner.query("select count(*)::int as n from ai_connection")).rows[0].n;
  applied = await migrate(owner);
}, 120_000);
afterAll(async () => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
  await owner?.end();
  await fixture?.end();
  await file?.drop();
});

describe("US-KI-07 migration 0057 names a connection that held its client id (issue 3397)", () => {
  it("US-KI-07 the seed holds the client ids as names, and the owner role sees no connection before the rename (PF-023)", async () => {
    expect(before).toHaveLength(SEED.length);
    expect(byId(before)[uid(21)]?.client_name).toBe(URL_CLIENT);
    expect(byId(before)[uid(23)]?.client_name).toBe("c".repeat(100));
    expect(ownerBefore).toBe(0);
  });

  it("US-KI-07 the file ran as part of the full chain", () => {
    expect(applied.some((f) => f.startsWith(FIRST))).toBe(true);
  });

  it("US-KI-07 a connection that held its client id gets the unnamed text, revoked ones too; a declared name stays", async () => {
    const after = byId(await readRows(fixture));
    for (const s of SEED) {
      expect(after[s.id]?.client_name, s.clientId).toBe(s.expect);
    }
  });

  it("US-KI-07 the rename keeps the account, the client and the revocation of each connection", async () => {
    const after = byId(await readRows(fixture));
    for (const s of SEED) {
      expect(after[s.id]).toMatchObject({ account_id: s.account, client_id: s.clientId });
      expect(after[s.id]?.revoked_at === null).toBe(!s.revoked);
    }
  });

  it("US-KI-07 the migration leaves the row rules of the table as they were", async () => {
    const policies = await fixture.query(
      "select policyname from pg_policies where tablename = 'ai_connection' order by policyname",
    );
    expect(policies.rows.map((r) => r.policyname)).toEqual(["tenant"]);
  });

  it("US-KI-07 the file runs once: a second run applies nothing", async () => {
    expect(await migrate(owner)).toEqual([]);
  });
});
