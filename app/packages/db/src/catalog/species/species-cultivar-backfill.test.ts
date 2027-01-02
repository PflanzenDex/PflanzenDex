import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFileDatabase, migrate, MIGRATIONS_DIRECTORY, openPool } from "../../kernel/index.ts";

// US-VAR-01, FR-VAR-01 (issue 1344): a cultivar entry approved before approval linked it gets its species, by genus and
// epithet (migration 0044). The owner of this database does not bypass row security, as in production.
const BEFORE = "0044";
const MIGRATION = "0044_catalog_backfill_cultivar_parent.sql";

type Entry = {
  epithet: string | null;
  cultivar: string | null;
  status: "proposal" | "curated" | "reviewed";
  linkedTo?: string;
};

// In insert order: a linked entry names one that stands above it.
const ENTRIES: Record<string, Entry> = {
  deliciosa: { epithet: "deliciosa", cultivar: null, status: "reviewed" },
  adansonii: { epithet: "adansonii", cultivar: null, status: "proposal" },
  genusAlone: { epithet: null, cultivar: null, status: "curated" },
  albo: { epithet: "deliciosa", cultivar: "Albo", status: "reviewed" },
  seeded: { epithet: "deliciosa", cultivar: "Aurea", status: "curated", linkedTo: "genusAlone" },
  noSpecies: { epithet: "adansonii", cultivar: "Mint", status: "reviewed" },
  hybrid: { epithet: null, cultivar: "Perle", status: "reviewed" },
  open: { epithet: "deliciosa", cultivar: "Open", status: "proposal" },
};

const account = randomUUID();
const id: Record<string, string> = Object.fromEntries(
  Object.keys(ENTRIES).map((name) => [name, randomUUID()]),
);
let file: Awaited<ReturnType<typeof createFileDatabase>>;
let owner: Pool;
let fixture: Pool;
let applied: string[] = [];
const madeDirs: string[] = [];

// Created as proposals, as a keeper does. The status is then set with the guard of the case off
// (`session_replication_role`, superuser only), the way a reviewer's decision would; the copy to `species` still runs.
async function seed(db: PoolClient) {
  await db.query("insert into account (id) values ($1)", [account]);
  for (const [name, e] of Object.entries(ENTRIES)) {
    const latin = ["Backfillus", e.epithet, e.cultivar && `'${e.cultivar}'`]
      .filter(Boolean)
      .join(" ");
    await db.query(
      `insert into review_case (account_id, object_kind, object_id, status)
       values ($1, 'species', $2, 'proposal')`,
      [account, id[name]],
    );
    await db.query(
      `insert into species (id, genus, epithet, cultivar, latin_name, parent_species_id, difficulty, standard_level,
         light_demand_lux, growth_measure, etiolation_signs, success_criteria, created_by)
       values ($1, 'Backfillus', $2, $3, $4, $5, 1, 2, 100, 'height', 'v', 'e', 'user')`,
      [id[name], e.epithet, e.cultivar, latin, e.linkedTo ? id[e.linkedTo] : null],
    );
    if (e.status === "proposal") continue;
    await db.query("set session_replication_role = replica");
    await db.query("update review_case set status = $2 where object_id = $1", [id[name], e.status]);
    await db.query("set session_replication_role = default");
  }
}

const parentOf = async (name: string) =>
  (
    await fixture.query<{ parent: string | null }>(
      "select parent_species_id as parent from species where id = $1",
      [id[name]],
    )
  ).rows[0]?.parent;

beforeAll(async () => {
  file = await createFileDatabase("cultivarlink");
  owner = openPool(file.ownerUrl);
  owner.on("error", () => undefined);
  fixture = openPool(file.fixtureUrl);
  fixture.on("error", () => undefined);
  const dir = mkdtempSync(join(tmpdir(), "cultivarlink-"));
  madeDirs.push(dir);
  for (const f of readdirSync(MIGRATIONS_DIRECTORY).filter((n) => n < BEFORE))
    copyFileSync(join(MIGRATIONS_DIRECTORY, f), join(dir, f));
  await migrate(owner, { directory: dir });
  const client = await fixture.connect();
  try {
    await seed(client);
  } finally {
    client.release();
  }
  applied = await migrate(owner);
}, 120_000);

afterAll(async () => {
  for (const d of madeDirs) rmSync(d, { recursive: true, force: true });
  await owner?.end();
  await fixture?.end();
  await file?.drop();
});

describe("US-VAR-01 the cultivar entries approved before get their species (migration 0044)", () => {
  it("US-VAR-01 the migration is applied once, after the approval link", () => {
    expect(applied[0]).toBe(MIGRATION);
    expect(applied.filter((name) => name === MIGRATION)).toEqual([MIGRATION]);
  });

  it("US-VAR-01 an approved cultivar gets the approved species of its genus and epithet", async () => {
    expect(await parentOf("albo")).toBe(id["deliciosa"]);
  });

  it("US-VAR-01 a link that exists stays", async () => {
    expect(await parentOf("seeded")).toBe(id["genusAlone"]);
  });

  it("US-VAR-01 stays unlinked without an approved species, without an epithet and as a proposal", async () => {
    for (const name of ["noSpecies", "hybrid", "open", "deliciosa", "genusAlone"])
      expect(await parentOf(name), name).toBeNull();
  });
});
