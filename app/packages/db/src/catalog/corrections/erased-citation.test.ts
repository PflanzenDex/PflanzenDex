import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFileDatabase, migrate, MIGRATIONS_DIRECTORY, openPool } from "../../kernel/index.ts";

// US-ACC-04 US-BES-16 (decided 2026-12-27, ADR 0027; issue 3332): migration 0037 replaces the reason in the provenance
// rows that accounts erased before the fix left behind. A row keeps its reason only while an accepted correction of a
// living keeper still has the same species, field, reason and value. Every other "keeper correction: <reason>" row
// becomes "keeper correction", and the values and the sources (the citations of other rows) stay. The migration runs as
// the owner, so the row rule of catalog_correction applies; the lookup has to be switched on for the check to see the
// living keepers' corrections at all.
const BEFORE = "0037";
const MIGRATION = "0037_catalog_erased_citation.sql";
const LIVING = "e0000000-0000-4000-8000-000000000001";
const REVIEWER = "e0000000-0000-4000-8000-000000000002";
const SPECIES = "e0000000-0000-4000-8000-000000000003";

let file: Awaited<ReturnType<typeof createFileDatabase>>;
let owner: Pool;
let fixture: Pool;
let applied: string[] = [];
let before: { field: string; version: number; value: string; citation: string | null }[] = [];
const madeDirs: string[] = [];

const provenance = async () =>
  (
    await fixture.query<{
      field: string;
      version: number;
      value: string;
      citation: string | null;
    }>(
      "select field, version, value, citation from catalog_field_provenance where species_id = $1 order by field, version",
      [SPECIES],
    )
  ).rows;

const citationOf = (rows: typeof before, field: string, version: number) =>
  rows.find((r) => r.field === field && r.version === version)?.citation;

/** The state 0036 leaves behind: an erased keeper's rows with the reason in the citation, next to a living keeper's. */
async function seed(db: Pool) {
  await db.query("insert into account (id, subject) values ($1, $2), ($3, $4)", [
    LIVING,
    "erased-citation-living",
    REVIEWER,
    "erased-citation-reviewer",
  ]);
  await db.query(
    `insert into review_case (account_id, object_kind, object_id, status) values ($1, 'species', $2, 'proposal')`,
    [LIVING, SPECIES],
  );
  await db.query(
    `insert into species (id, genus, epithet, latin_name, german_name, difficulty, standard_level, light_demand_lux,
       growth_measure, etiolation_signs, success_criteria, created_by)
     values ($1, 'Erasedcite', 'alpha', 'Erasedcite alpha', 'Alpha', 1, 2, 15000, 'height', 'Lange Internodien.',
       'Kompakter Wuchs.', 'user')`,
    [SPECIES],
  );
  // The living keeper's accepted correction of german_name: its row keeps the reason. The insert always opens a
  // correction (catalog_correction_guard), so the decision is written the way the reviewer's accept writes it.
  await db.query(
    `insert into catalog_correction (account_id, species_id, field, old_value, proposed_value, reason)
     values ($1, $2, 'german_name', 'Alpha', 'Living value', 'Living reason')`,
    [LIVING, SPECIES],
  );
  const decide = await db.connect();
  try {
    await decide.query("begin");
    await decide.query("select set_config('app.correction_decision', 'on', true)");
    await decide.query(
      `update catalog_correction set status = 'accepted', decided_by = $1, decided_at = now()
        where account_id = $2 and species_id = $3`,
      [REVIEWER, LIVING, SPECIES],
    );
    await decide.query("commit");
  } finally {
    decide.release();
  }
  const row = (field: string, version: number, value: string, origin: string, citation: string) =>
    db.query(
      `insert into catalog_field_provenance (species_id, field, version, value, origin, citation, set_by)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [SPECIES, field, version, value, origin, citation, REVIEWER],
    );
  await row("german_name", 2, "Living value", "community", "keeper correction: Living reason");
  // The erased keeper's accepted correction and the revert copy a reviewer made of it (no correction row is left).
  await row("family_latin", 2, "Orphan value", "community", "keeper correction: Orphan reason");
  await row("family_latin", 3, "Orphan value", "reviewer", "keeper correction: Orphan reason");
  // Same reason text as the living keeper, but another value: the living keeper's correction does not explain this row.
  await row("german_name", 3, "Other value", "community", "keeper correction: Living reason");
  // A source is a citation of its own and stays; a neutral row stays as it is.
  await row("botanical_story", 2, "Story", "community", "Buch S. 4");
  await row("botanical_story", 3, "Story again", "community", "keeper correction");
}

beforeAll(async () => {
  file = await createFileDatabase("erasedcite");
  owner = openPool(file.ownerUrl);
  owner.on("error", () => undefined);
  fixture = openPool(file.fixtureUrl);
  fixture.on("error", () => undefined);
  const dir = mkdtempSync(join(tmpdir(), "erasedcite-"));
  madeDirs.push(dir);
  for (const f of readdirSync(MIGRATIONS_DIRECTORY).filter((n) => n < BEFORE))
    copyFileSync(join(MIGRATIONS_DIRECTORY, f), join(dir, f));
  await migrate(owner, { directory: dir });
  await seed(fixture);
  before = await provenance();
  // The directory ends at this migration: the migrations after it (0038, 0039) are applied by their own tests.
  copyFileSync(join(MIGRATIONS_DIRECTORY, MIGRATION), join(dir, MIGRATION));
  applied = await migrate(owner, { directory: dir });
}, 120_000);

afterAll(async () => {
  for (const d of madeDirs) rmSync(d, { recursive: true, force: true });
  await owner?.end();
  await fixture?.end();
  await file?.drop();
});

describe("US-ACC-04 US-BES-16 the erased keepers' reasons leave the provenance (migration 0037)", () => {
  it("US-ACC-04 the migration is applied once, after the migrations of the previous app version", () => {
    expect(applied).toEqual([MIGRATION]);
  });

  it("US-BES-16 before the migration the erased keeper's reason sits in the citation (the rows it corrects)", () => {
    expect(citationOf(before, "family_latin", 2)).toBe("keeper correction: Orphan reason");
    expect(citationOf(before, "family_latin", 3)).toBe("keeper correction: Orphan reason");
  });

  it("US-BES-16 the accepted correction of the erased keeper and its revert copy get the neutral citation", async () => {
    const rows = await provenance();
    expect(rows.find((r) => r.field === "family_latin" && r.version === 2)).toEqual({
      field: "family_latin",
      version: 2,
      value: "Orphan value",
      citation: "keeper correction",
    });
    expect(rows.find((r) => r.field === "family_latin" && r.version === 3)).toEqual({
      field: "family_latin",
      version: 3,
      value: "Orphan value",
      citation: "keeper correction",
    });
  });

  it("US-BES-16 a row whose reason is still the accepted correction of a living keeper keeps the reason (the owner sees the corrections)", async () => {
    const rows = await provenance();
    expect(rows.find((r) => r.field === "german_name" && r.version === 2)?.citation).toBe(
      "keeper correction: Living reason",
    );
  });

  it("US-BES-16 another value under the same reason is not explained by the living keeper's correction and becomes neutral", async () => {
    const rows = await provenance();
    expect(rows.find((r) => r.field === "german_name" && r.version === 3)).toEqual({
      field: "german_name",
      version: 3,
      value: "Other value",
      citation: "keeper correction",
    });
  });

  it("US-ACC-04 a source citation and a neutral citation stay as they are, and no value changes", async () => {
    const rows = await provenance();
    expect(rows.find((r) => r.field === "botanical_story" && r.version === 2)?.citation).toBe(
      "Buch S. 4",
    );
    expect(rows.find((r) => r.field === "botanical_story" && r.version === 3)?.citation).toBe(
      "keeper correction",
    );
    expect(rows.map((r) => [r.field, r.version, r.value])).toEqual(
      before.map((r) => [r.field, r.version, r.value]),
    );
  });

  it("US-BES-16 no citation of the migrated rows contains the reason of the erased keeper any more", async () => {
    const rows = await provenance();
    expect(rows.filter((r) => r.citation?.includes("Orphan reason"))).toEqual([]);
  });
});
