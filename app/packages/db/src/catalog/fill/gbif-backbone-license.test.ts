import { randomUUID } from "node:crypto";
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  migrate,
  MIGRATIONS_DIRECTORY,
  openAdminPool,
  openPool,
  testDatabaseUrl,
} from "../../kernel/index.ts";

// US-BES-12, FR-BES-20, E-25 (decided 2026-12-27, ADR 0026; issue 3327): migration 0036 corrects the rows the fill wrote
// as CC0-1.0 for GBIF. A scratch database is migrated up to 0035 (the state the rows were written in), filled with rows
// of every licence and origin, then migrated to the end. Only the GBIF rows change; Wikidata, Wikipedia and operator rows
// keep their licence.
const BEFORE = "0036";
const MIGRATION = "0036_catalog_gbif_backbone_license.sql";
const DB = `gbiflicense_${randomUUID().replace(/-/g, "").slice(0, 8)}`;
const madeDirs: string[] = [];

const uid = (n: number) => `f0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CASE = uid(1); // a species with GBIF, Wikidata and Wikipedia rows
const OPERATOR = uid(2); // a species the operator curated: operator provenance, no source
const KEEPER = uid(3); // the account whose proposal case each species needs (species belong to a review case)

let admin: pg.Pool;
let scratch: pg.Pool;
let applied: string[] = [];
let wrote: {
  snapshots: { source: string; license: string }[];
  provenance: { field: string; origin: string; source: string | null; license: string }[];
};

const snapshots = async (speciesId: string) =>
  (
    await scratch.query<{ source: string; license: string }>(
      "select source, license from catalog_source_snapshot where species_id = $1 order by source",
      [speciesId],
    )
  ).rows;
const provenance = async (speciesId: string) =>
  (
    await scratch.query<{ field: string; origin: string; source: string | null; license: string }>(
      "select field, origin, source, license from catalog_field_provenance where species_id = $1 order by field",
      [speciesId],
    )
  ).rows;

/** Two species, written the way the fill and the operator batch wrote them before 0036. */
async function seed(db: pg.Pool) {
  await db.query("insert into account (id, subject) values ($1, $2)", [KEEPER, "gbiflic-keeper"]);
  for (const [id, n] of [
    [CASE, 1],
    [OPERATOR, 2],
  ] as const) {
    await db.query(
      "insert into review_case (account_id, object_kind, object_id, status) values ($1, 'species', $2, 'proposal')",
      [KEEPER, id],
    );
    await db.query(
      `insert into species (id, genus, epithet, latin_name, german_name, difficulty, standard_level, light_demand_lux,
         growth_measure, etiolation_signs, success_criteria, created_by)
       values ($1, $2, 'alpha', $3, 'Alpha', 1, 2, 15000, 'height', 'Lange Internodien.', 'Kompakter Wuchs.', 'user')`,
      [id, `Gbiflic${n}`, `Gbiflic${n} alpha`],
    );
  }
  const snapshot = (speciesId: string, source: string, license: string) =>
    db.query(
      `insert into catalog_source_snapshot (species_id, source, source_id, retrieved_at, link, license)
       values ($1, $2, '1', '2026-10-18T10:00:00Z', $3, $4)`,
      [speciesId, source, `https://example.org/${source}`, license],
    );
  await snapshot(CASE, "gbif", "CC0-1.0");
  await snapshot(CASE, "wikidata", "CC0-1.0");
  await snapshot(CASE, "wikipedia", "CC-BY-SA-4.0");
  await snapshot(OPERATOR, "wikidata", "CC0-1.0");
  const fromSource = (field: string, source: string, license: string) =>
    db.query(
      `insert into catalog_field_provenance (species_id, field, version, value, origin, source, link, license, retrieved_on)
       values ($1, $2, 1, 'x', 'source', $3, $4, $5, '2026-10-18')`,
      [CASE, field, source, `https://example.org/${source}`, license],
    );
  await fromSource("family_latin", "gbif", "CC0-1.0");
  await fromSource("german_name", "wikidata", "CC0-1.0");
  await fromSource("botanical_story", "wikipedia", "CC-BY-SA-4.0");
  await db.query(
    `insert into catalog_field_provenance (species_id, field, version, value, origin, source, license, retrieved_on)
     values ($1, 'family_latin', 1, 'Araceae', 'operator', null, 'CC0-1.0', '2026-10-30')`,
    [OPERATOR],
  );
}

beforeAll(async () => {
  admin = openAdminPool();
  await admin.query(`create database ${DB}`);
  const url = new URL(testDatabaseUrl());
  url.pathname = `/${DB}`;
  scratch = openPool(url.toString());
  scratch.on("error", () => undefined);
  const dir = mkdtempSync(join(tmpdir(), "gbiflicense-"));
  madeDirs.push(dir);
  for (const f of readdirSync(MIGRATIONS_DIRECTORY).filter((n) => n < BEFORE))
    copyFileSync(join(MIGRATIONS_DIRECTORY, f), join(dir, f));
  await migrate(scratch, { directory: dir });
  await seed(scratch);
  wrote = { snapshots: await snapshots(CASE), provenance: await provenance(CASE) };
  applied = await migrate(scratch);
}, 120_000);
afterAll(async () => {
  for (const d of madeDirs) rmSync(d, { recursive: true, force: true });
  await scratch.end();
  await admin.query(`drop database if exists ${DB} with (force)`);
  await admin.end();
});

describe("US-BES-12 the GBIF licence migration (0036)", () => {
  it("US-BES-12 FR-BES-20 the fill wrote CC0-1.0 for GBIF before the migration (the rows it corrects)", () => {
    expect(wrote.snapshots).toContainEqual({ source: "gbif", license: "CC0-1.0" });
    expect(wrote.provenance).toContainEqual({
      field: "family_latin",
      origin: "source",
      source: "gbif",
      license: "CC0-1.0",
    });
  });

  it("US-BES-12 FR-BES-20 applies the migration on the filled database", () => {
    expect(applied).toContain(MIGRATION);
  });

  it("US-BES-12 FR-BES-20 moves the GBIF snapshot from CC0-1.0 to CC-BY-4.0 and leaves Wikidata and Wikipedia", async () => {
    expect(await snapshots(CASE)).toEqual([
      { source: "gbif", license: "CC-BY-4.0" },
      { source: "wikidata", license: "CC0-1.0" },
      { source: "wikipedia", license: "CC-BY-SA-4.0" },
    ]);
  });

  it("US-BES-12 FR-BES-20 moves the GBIF field provenance and keeps every other licence and origin", async () => {
    expect(await provenance(CASE)).toEqual([
      { field: "botanical_story", origin: "source", source: "wikipedia", license: "CC-BY-SA-4.0" },
      { field: "family_latin", origin: "source", source: "gbif", license: "CC-BY-4.0" },
      { field: "german_name", origin: "source", source: "wikidata", license: "CC0-1.0" },
    ]);
  });

  it("US-BES-12 FR-BES-20 keeps the CC0-1.0 of operator entries, which have no source", async () => {
    expect(await provenance(OPERATOR)).toEqual([
      { field: "family_latin", origin: "operator", source: null, license: "CC0-1.0" },
    ]);
    expect(await snapshots(OPERATOR)).toEqual([{ source: "wikidata", license: "CC0-1.0" }]);
  });

  it("US-BES-12 FR-BES-20 running the migration again applies nothing and changes nothing", async () => {
    expect(await migrate(scratch)).toEqual([]);
    expect(await snapshots(CASE)).toEqual([
      { source: "gbif", license: "CC-BY-4.0" },
      { source: "wikidata", license: "CC0-1.0" },
      { source: "wikipedia", license: "CC-BY-SA-4.0" },
    ]);
  });
});
