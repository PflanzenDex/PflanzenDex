import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { createFileDatabase, migrate, openPool, withAccount } from "../../kernel/index.ts";
import { ensureOperatorAccount, startSeeds } from "../../start-seeds.ts";
import { SpeciesPostgres } from "../index.ts";
import { nameKey } from "./name-key.ts";
import type { SeedText } from "./seed-folder.ts";
import { CatalogSeedError, applySeeds } from "./seed-runner.ts";

// US-BES-12, FR-BES-29, US-VAR-01, DM-BES-06, DM-BES-11: the runner applies each seed once, in one transaction, with its
// history row and the provenance of every value. Each test runs on a database of its own, migrated to the schema.
const TODAY = "2026-12-18";
const SEED_ACCOUNT = "catalog-seeds-runner-test";

const src = (name: "gbif" | "wikipedia", url: string) => ({
  source: name,
  url,
  license: name === "gbif" ? "CC-BY-4.0" : "CC-BY-SA-4.0",
  retrievedOn: "2026-12-01",
});
const gbif = (key: number) => src("gbif", `https://www.gbif.org/species/${key}`);

/** A species row with a GBIF key and its sources, as the format document writes it. */
const species = (latin: string, key: number, extra: Record<string, unknown> = {}) => ({
  kind: "species",
  latin,
  species: null,
  cultivar: null,
  tradeNames: [],
  german: null,
  english: null,
  familyLatin: null,
  familyGerman: null,
  synonyms: [],
  gbifAcceptedKey: key,
  sources: { latin: gbif(key), gbifAcceptedKey: gbif(key) },
  ...extra,
});

/** A cultivar row: its species is the Latin name without the cultivar (DM-VAR-01). */
const cultivar = (speciesName: string, name: string) => ({
  kind: "cultivar",
  latin: `${speciesName} '${name}'`,
  species: speciesName,
  cultivar: name,
  tradeNames: [],
  german: null,
  english: null,
  familyLatin: null,
  familyGerman: null,
  synonyms: [],
  gbifAcceptedKey: null,
  sources: { latin: src("wikipedia", "https://en.wikipedia.org/wiki/Monstera_deliciosa") },
});

const file = (name: string, rows: unknown[]): SeedText => ({
  name,
  content: JSON.stringify({ format: 1, rows }),
});

interface Db {
  readonly owner: Pool;
  readonly admin: Pool;
  readonly operator: string;
  drop(): Promise<void>;
}

/** A database of its own with the schema migrated; the operator account is created as the seed start does. */
async function freshDb(): Promise<Db> {
  const created = await createFileDatabase("catseeds");
  const owner = openPool(created.ownerUrl);
  owner.on("error", () => undefined);
  await migrate(owner);
  const operator = await ensureOperatorAccount(owner, SEED_ACCOUNT);
  const admin = openPool(created.fixtureUrl, true);
  return {
    owner,
    admin,
    operator,
    drop: async () => {
      await owner.end();
      await admin.end();
      await created.drop();
    },
  };
}

async function count(db: Db, table: string): Promise<number> {
  const r = await db.admin.query<{ n: number }>(`select count(*)::int as n from ${table}`);
  return r.rows[0]?.n ?? -1;
}

async function refusedWith(promise: Promise<unknown>): Promise<string[]> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof CatalogSeedError) return error.issues.map((i) => i.rule);
    throw error;
  }
  throw new Error("expected the runner to refuse the folder");
}

describe("US-VAR-02 a cultivar by its trade names", () => {
  it("US-VAR-02 the search finds a cultivar by any of its trade names, with the trade name as the hit text", async () => {
    const db = await freshDb();
    try {
      const trade = {
        tradeNames: ["Thai Constellation", "Albo Variegata"],
        sources: {
          latin: src("wikipedia", "https://en.wikipedia.org/wiki/Monstera_deliciosa"),
          tradeNames: [
            {
              ...src("wikipedia", "https://en.wikipedia.org/wiki/Monstera_deliciosa"),
              items: ["Thai Constellation", "Albo Variegata"],
            },
          ],
        },
      };
      await applySeeds(
        db.owner,
        [
          file("V001__start-list.json", [
            species("Monstera deliciosa", 2_000_000),
            { ...cultivar("Monstera deliciosa", "Albo"), ...trade },
          ]),
        ],
        db.operator,
        TODAY,
      );
      const reader = new SpeciesPostgres(db.owner);
      const cases: [term: string, display: string][] = [
        ["Thai Constellation", "Thai Constellation"],
        ["albo variegata", "Albo Variegata"],
      ];
      for (const [term, display] of cases) {
        const hits = (await reader.search(db.operator, nameKey(term))).species;
        expect(hits.map((h) => [h.latinName, h.hit])).toEqual([
          ["Monstera deliciosa 'Albo'", { field: "trade", display }],
        ]);
      }
    } finally {
      await db.drop();
    }
  }, 120_000);
});

const UNI_LINK = "https://plants.ces.ncsu.edu/plants/stromanthe-thalia/";
const WIKI_LINK = "https://en.wikipedia.org/wiki/Stromanthe_thalia";
const SEED_FOLDER = new URL("../../../seeds/catalog", import.meta.url).pathname;

describe("FR-BES-29 US-VAR-01 the sources of the trade names of a cultivar", () => {
  it("FR-BES-29 each trade name keeps the source, link and day of the source that states it; a split list cites none", async () => {
    const db = await freshDb();
    try {
      const cultivarRow = {
        ...cultivar("Stromanthe thalia", "Triostar"),
        tradeNames: ["Tristar", "Happy Leaf"],
        sources: {
          latin: src("wikipedia", WIKI_LINK),
          tradeNames: [
            {
              source: "university",
              url: UNI_LINK,
              license: "facts-only",
              retrievedOn: "2026-12-02",
              items: ["Tristar"],
            },
            {
              source: "wikipedia",
              url: WIKI_LINK,
              license: "CC-BY-SA-4.0",
              retrievedOn: "2026-12-03",
              items: ["Happy Leaf"],
            },
          ],
        },
      };
      await applySeeds(
        db.owner,
        [file("V001__start-list.json", [species("Stromanthe thalia", 2_000_001), cultivarRow])],
        db.operator,
        TODAY,
      );
      const names = await db.admin.query(
        `select display, source, link, license, retrieved_on::text as day
           from species_name where field = 'trade' order by display`,
      );
      expect(names.rows).toEqual([
        {
          display: "Happy Leaf",
          source: "wikipedia",
          link: WIKI_LINK,
          license: "CC-BY-SA-4.0",
          day: "2026-12-03",
        },
        {
          display: "Tristar",
          source: "university",
          link: UNI_LINK,
          license: "facts-only",
          day: "2026-12-02",
        },
      ]);
      const trade = await db.admin.query(
        "select origin, source, value from catalog_field_provenance where field = 'trade_names'",
      );
      expect(trade.rows).toEqual([
        { origin: "operator", source: null, value: "Tristar; Happy Leaf" },
      ]);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("FR-BES-29 the seed folder of the repository applies on a fresh database with no skip and no held trade name", async () => {
    const db = await freshDb();
    try {
      const reports = await startSeeds(
        db.owner,
        SEED_FOLDER,
        { CATALOG_SEED: "on" },
        new Date(2026, 11, 31, 12),
      );
      expect(reports?.map((r) => r.state)).toEqual(reports?.map(() => "applied"));
      expect(reports?.flatMap((r) => r.skipped)).toEqual([]);
      expect(reports?.flatMap((r) => r.heldTradeNames)).toEqual([]);

      // US-BES-12: the species and its cultivar are two entries; the cultivar takes its family from the linked species.
      const monstera = await db.admin.query<{
        entry_kind: string;
        latin_name: string;
        parent_name: string | null;
        family: string | null;
      }>(
        `select c.entry_kind, c.latin_name, p.latin_name as parent_name,
                coalesce(p.family_latin, c.family_latin) as family
           from species c
           left join species p on p.id = c.parent_species_id
          where c.latin_name in ('Monstera deliciosa', 'Monstera deliciosa ''Albo Variegata''')
          order by c.entry_kind`,
      );
      expect(monstera.rows).toEqual([
        {
          entry_kind: "cultivar",
          latin_name: "Monstera deliciosa 'Albo Variegata'",
          parent_name: "Monstera deliciosa",
          family: "Araceae",
        },
        {
          entry_kind: "species",
          latin_name: "Monstera deliciosa",
          parent_name: null,
          family: "Araceae",
        },
      ]);
    } finally {
      await db.drop();
    }
  }, 300_000);
});

describe("US-BES-12 the start of the seeds after the schema", () => {
  it("US-BES-12 CATALOG_SEED=off skips the seeds: the folder is not read and no history row is written", async () => {
    const db = await freshDb();
    try {
      const reports = await startSeeds(
        db.owner,
        "/no/such/seed-folder",
        { CATALOG_SEED: "off" },
        new Date(2026, 11, 18, 12),
      );
      expect(reports).toBeNull();
      expect(await count(db, "catalog_seed_history")).toBe(0);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("US-BES-12 CATALOG_SEED=on applies the folder once; a second start changes nothing", async () => {
    const db = await freshDb();
    const dir = mkdtempSync(join(tmpdir(), "catseeds-"));
    try {
      writeFileSync(
        join(dir, "V001__start-list.json"),
        JSON.stringify({ format: 1, rows: [species("Aloe vera", 42)] }),
      );
      const now = new Date(2026, 11, 18, 12);
      const first = await startSeeds(db.owner, dir, { CATALOG_SEED: "on" }, now);
      expect(first?.map((r) => r.state)).toEqual(["applied"]);
      const second = await startSeeds(db.owner, dir, { CATALOG_SEED: "on" }, now);
      expect(second?.map((r) => r.state)).toEqual(["unchanged"]);
      expect(await count(db, "species")).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await db.drop();
    }
  }, 120_000);

  it("US-BES-12 the test databases run without the seeds: the test setup sets CATALOG_SEED=off", async () => {
    const db = await freshDb();
    try {
      expect(await startSeeds(db.owner, "/no/such/seed-folder", process.env)).toBeNull();
    } finally {
      await db.drop();
    }
  }, 120_000);
});

describe("US-BES-12 the seed runner", () => {
  it("US-BES-12 a seed applied twice changes nothing: the second run reports it unchanged", async () => {
    const db = await freshDb();
    try {
      const files = [file("V001__start-list.json", [species("Aloe vera", 42)])];
      const first = await applySeeds(db.owner, files, db.operator, TODAY);
      expect(first.map((r) => [r.name, r.state, r.created])).toEqual([
        ["V001__start-list.json", "applied", 1],
      ]);
      const second = await applySeeds(db.owner, files, db.operator, TODAY);
      expect(second.map((r) => [r.state, r.created])).toEqual([["unchanged", 0]]);
      expect(await count(db, "species")).toBe(1);
      expect(await count(db, "catalog_seed_history")).toBe(1);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("US-BES-12 a changed seed that was applied fails and writes nothing", async () => {
    const db = await freshDb();
    try {
      await applySeeds(
        db.owner,
        [file("V001__start-list.json", [species("Aloe vera", 42)])],
        db.operator,
        TODAY,
      );
      const rules = await refusedWith(
        applySeeds(
          db.owner,
          [file("V001__start-list.json", [species("Aloe barbadensis", 43)])],
          db.operator,
          TODAY,
        ),
      );
      expect(rules).toEqual(["history"]);
      expect(await count(db, "species")).toBe(1);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("US-BES-12 an applied seed missing from the folder fails, and a new seed below an applied one fails", async () => {
    const db = await freshDb();
    try {
      await applySeeds(
        db.owner,
        [file("V002__second.json", [species("Aloe vera", 42)])],
        db.operator,
        TODAY,
      );
      expect(await refusedWith(applySeeds(db.owner, [], db.operator, TODAY))).toEqual(["history"]);
      const below = await refusedWith(
        applySeeds(
          db.owner,
          [
            file("V001__first.json", [species("Monstera deliciosa", 7)]),
            file("V002__second.json", [species("Aloe vera", 42)]),
          ],
          db.operator,
          TODAY,
        ),
      );
      expect(below).toEqual(["order"]);
      expect(await count(db, "species")).toBe(1);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("US-BES-12 a folder that breaks a check writes nothing, not even its good seeds", async () => {
    const db = await freshDb();
    try {
      const rules = await refusedWith(
        applySeeds(
          db.owner,
          [file("V001__start-list.json", [species("Aloe vera", 42), species("Aloe vera", 42)])],
          db.operator,
          TODAY,
        ),
      );
      expect(rules).toContain("duplicate");
      expect(await count(db, "species")).toBe(0);
      expect(await count(db, "catalog_seed_history")).toBe(0);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("US-BES-12 a row that the database refuses rolls back its whole version and keeps the versions before it", async () => {
    const db = await freshDb();
    try {
      await db.owner.query(
        "alter table species add constraint seed_test_refuses check (genus <> 'Monstera')",
      );
      const run = applySeeds(
        db.owner,
        [
          file("V001__first.json", [species("Ficus elastica", 41)]),
          file("V002__second.json", [species("Aloe vera", 42), species("Monstera deliciosa", 43)]),
        ],
        db.operator,
        TODAY,
      );
      await expect(run).rejects.toThrow("seed_test_refuses");
      const names = await db.admin.query<{ latin_name: string }>("select latin_name from species");
      expect(names.rows).toEqual([{ latin_name: "Ficus elastica" }]);
      const history = await db.admin.query<{ name: string }>(
        "select name from catalog_seed_history",
      );
      expect(history.rows).toEqual([{ name: "V001__first.json" }]);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("US-BES-12 two processes that start at the same time apply a seed once; the other finds it applied", async () => {
    const db = await freshDb();
    try {
      const files = [file("V001__start-list.json", [species("Aloe vera", 42)])];
      const runs = await Promise.all([
        applySeeds(db.owner, files, db.operator, TODAY),
        applySeeds(db.owner, files, db.operator, TODAY),
      ]);
      expect(runs.map(([r]) => r?.state).sort()).toEqual(["applied", "unchanged"]);
      expect(await count(db, "species")).toBe(1);
      expect(await count(db, "catalog_seed_history")).toBe(1);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("US-VAR-01 the Monstera and its Albo cultivar give two entries, the cultivar linked to its species", async () => {
    const db = await freshDb();
    try {
      const [report] = await applySeeds(
        db.owner,
        [
          file("V001__start-list.json", [
            species("Monstera deliciosa", 2_000_000),
            cultivar("Monstera deliciosa", "Albo"),
          ]),
        ],
        db.operator,
        TODAY,
      );
      expect(report?.created).toBe(2);
      const rows = await db.admin.query<{
        entry_kind: string;
        latin_name: string;
        parent_name: string | null;
      }>(
        `select c.entry_kind, c.latin_name, p.latin_name as parent_name
           from species c
           left join species p on p.id = c.parent_species_id
          where c.genus = 'Monstera'
          order by c.entry_kind`,
      );
      expect(rows.rows).toEqual([
        {
          entry_kind: "cultivar",
          latin_name: "Monstera deliciosa 'Albo'",
          parent_name: "Monstera deliciosa",
        },
        { entry_kind: "species", latin_name: "Monstera deliciosa", parent_name: null },
      ]);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("US-VAR-01 a cultivar without species has no parent while its genus is no approved entry (owner decision 2026-12-31)", async () => {
    const db = await freshDb();
    try {
      const hybrid = { ...cultivar("Philodendron", "Pink Princess"), species: null };
      const [report] = await applySeeds(
        db.owner,
        [file("V001__start-list.json", [hybrid])],
        db.operator,
        TODAY,
      );
      expect(report?.created).toBe(1);
      const rows = await db.admin.query<{ latin_name: string; parent_name: string | null }>(
        `select c.latin_name, p.latin_name as parent_name
           from species c
           left join species p on p.id = c.parent_species_id
          where c.cultivar is not null`,
      );
      expect(rows.rows).toEqual([
        { latin_name: "Philodendron 'Pink Princess'", parent_name: null },
      ]);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("US-VAR-01 a cultivar without species links to the approved entry of its genus alone (owner decision 2026-12-31)", async () => {
    const db = await freshDb();
    try {
      // An approved genus entry, as the approval of a keeper's proposal writes it: a curated review case, the Latin name, no epithet.
      const genusId = randomUUID();
      await withAccount(db.owner, db.operator, async (c) => {
        await c.query(
          "insert into review_case (account_id, object_kind, object_id, status) values ($1, 'species', $2, 'curated')",
          [db.operator, genusId],
        );
        await c.query(
          `insert into species (id, created_by, latin_name, genus, difficulty, standard_level, light_demand_lux,
             growth_measure, etiolation_signs, success_criteria)
           values ($1, 'operator', 'Philodendron', 'Philodendron', 1, 2, 15000,
             'height', 'Triebe werden lang.', 'Kompakter Wuchs.')`,
          [genusId],
        );
        await c.query(
          "insert into species_name (species_id, field, display, norm) values ($1, 'latin', 'Philodendron', 'philodendron')",
          [genusId],
        );
      });
      const hybrid = { ...cultivar("Philodendron", "Pink Princess"), species: null };
      const [report] = await applySeeds(
        db.owner,
        [file("V001__start-list.json", [hybrid])],
        db.operator,
        TODAY,
      );
      expect(report?.created).toBe(1);
      const rows = await db.admin.query<{ latin_name: string; parent_name: string | null }>(
        `select c.latin_name, p.latin_name as parent_name
           from species c
           left join species p on p.id = c.parent_species_id
          where c.cultivar is not null`,
      );
      expect(rows.rows).toEqual([
        { latin_name: "Philodendron 'Pink Princess'", parent_name: "Philodendron" },
      ]);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("US-VAR-01 a cultivar without species does not link to an unapproved genus proposal of the operator (owner decision 2026-12-31)", async () => {
    const db = await freshDb();
    try {
      // The operator's own genus proposal, not approved yet: a review case in status proposal.
      const genusId = randomUUID();
      await withAccount(db.owner, db.operator, async (c) => {
        await c.query(
          "insert into review_case (account_id, object_kind, object_id, status) values ($1, 'species', $2, 'proposal')",
          [db.operator, genusId],
        );
        await c.query(
          `insert into species (id, created_by, latin_name, genus, difficulty, standard_level, light_demand_lux,
             growth_measure, etiolation_signs, success_criteria)
           values ($1, 'operator', 'Philodendron', 'Philodendron', 1, 2, 15000,
             'height', 'Triebe werden lang.', 'Kompakter Wuchs.')`,
          [genusId],
        );
        await c.query(
          "insert into species_name (species_id, field, display, norm) values ($1, 'latin', 'Philodendron', 'philodendron')",
          [genusId],
        );
      });
      const hybrid = { ...cultivar("Philodendron", "Pink Princess"), species: null };
      const [report] = await applySeeds(
        db.owner,
        [file("V001__start-list.json", [hybrid])],
        db.operator,
        TODAY,
      );
      expect(report?.created).toBe(1);
      const rows = await db.admin.query<{ parent_name: string | null }>(
        `select p.latin_name as parent_name
           from species c
           left join species p on p.id = c.parent_species_id
          where c.cultivar is not null`,
      );
      expect(rows.rows).toEqual([{ parent_name: null }]);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("FR-BES-29 a species whose GBIF key an entry holds is folded into it as a synonym", async () => {
    const db = await freshDb();
    try {
      const first = file("V001__start-list.json", [species("Aloe vera", 42)]);
      await applySeeds(db.owner, [first], db.operator, TODAY);
      // The whole folder goes to the runner each time: the applied V001 stays in it, unchanged.
      const more = file("V002__more.json", [species("Aloe barbadensis", 42)]);
      const reports = await applySeeds(db.owner, [first, more], db.operator, TODAY);
      const report = reports.find((r) => r.name === "V002__more.json");
      expect(report?.folded).toEqual(["Aloe barbadensis"]);
      expect(report?.created).toBe(0);
      expect(await count(db, "species")).toBe(1);
      const syn = await db.admin.query<{ display: string }>(
        "select display from species_name where field = 'synonym'",
      );
      expect(syn.rows.map((r) => r.display)).toEqual(["Aloe barbadensis"]);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("US-BES-12 a row whose name key an entry already has is skipped and reported", async () => {
    const db = await freshDb();
    try {
      const first = file("V001__start-list.json", [species("Aloe vera", 42)]);
      await applySeeds(db.owner, [first], db.operator, TODAY);
      const again = file("V002__again.json", [species("Aloe vera", 42)]);
      const reports = await applySeeds(db.owner, [first, again], db.operator, TODAY);
      const report = reports.find((r) => r.name === "V002__again.json");
      expect(report?.skipped).toEqual(["Aloe vera"]);
      expect(report?.created).toBe(0);
      expect(await count(db, "species")).toBe(1);
    } finally {
      await db.drop();
    }
  }, 120_000);

  it("DM-BES-06 every value that the seed sets is stored with its source, link, license and day", async () => {
    const db = await freshDb();
    try {
      await applySeeds(
        db.owner,
        [file("V001__start-list.json", [species("Aloe vera", 42)])],
        db.operator,
        TODAY,
      );
      const rows = await db.admin.query<{
        field: string;
        origin: string;
        source: string;
        link: string;
        license: string;
        retrieved_on: string;
      }>(
        `select field, origin, source, link, license, retrieved_on::text as retrieved_on
             from catalog_field_provenance order by field`,
      );
      expect(rows.rows).toEqual([
        {
          field: "gbif_accepted_key",
          origin: "source",
          source: "gbif",
          link: "https://www.gbif.org/species/42",
          license: "CC-BY-4.0",
          retrieved_on: "2026-12-01",
        },
        {
          field: "latin_name",
          origin: "source",
          source: "gbif",
          link: "https://www.gbif.org/species/42",
          license: "CC-BY-4.0",
          retrieved_on: "2026-12-01",
        },
      ]);
    } finally {
      await db.drop();
    }
  }, 120_000);
});
