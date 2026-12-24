import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { createFileDatabase, migrate, openPool } from "../../../kernel/index.ts";
import { ensureOperatorAccount, startSeeds } from "../../../start-seeds.ts";
import { CatalogSeedError, applySeeds } from "../seed-runner.ts";
import type { SeedText } from "../seed-folder.ts";

// US-BES-12, FR-BES-30, DM-BES-06, DM-BES-11: the care seeds fill the unknown care values of approved entries, once per
// file, in one transaction with the history row. Each test runs on a database of its own, migrated to the schema.
const TODAY = "2026-12-18";
const SEED_ACCOUNT = "care-seeds-runner-test";
const WIKI = "https://en.wikipedia.org/wiki/Monstera_deliciosa";

const src = (name: "gbif" | "wikipedia", url: string) => ({
  source: name,
  url,
  license: name === "gbif" ? "CC-BY-4.0" : "CC-BY-SA-4.0",
  retrievedOn: "2026-12-01",
});
const gbif = (key: number) => src("gbif", `https://www.gbif.org/species/${key}`);

/** A V species row with its GBIF key and, for its synonyms, one list source with the items (a V seed as the format writes it). */
const species = (latin: string, key: number, extra: Record<string, unknown> = {}) => {
  const synonyms = (extra.synonyms as string[] | undefined) ?? [];
  const listSource = synonyms.length > 0 ? { synonyms: [{ ...gbif(key), items: synonyms }] } : {};
  return {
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
    sources: { latin: gbif(key), gbifAcceptedKey: gbif(key), ...listSource },
    ...extra,
  };
};

/** A care row: the values with one source each, unless the test passes its own sources. */
const care = (
  latin: string,
  values: Record<string, unknown>,
  sources?: Record<string, unknown>,
) => ({
  latin,
  values,
  sources:
    sources ?? Object.fromEntries(Object.keys(values).map((k) => [k, src("wikipedia", WIKI)])),
});

const vFile = (name: string, rows: unknown[]): SeedText => ({
  name,
  content: JSON.stringify({ format: 1, rows }),
});
const cFile = (name: string, rows: unknown[]): SeedText => ({
  name,
  content: JSON.stringify({ format: 1, kind: "care", rows }),
});

interface Db {
  readonly owner: Pool;
  readonly admin: Pool;
  readonly operator: string;
  drop(): Promise<void>;
}

/** A database of its own with the schema migrated; the operator account is created as the seed start does. */
async function freshDb(): Promise<Db> {
  const created = await createFileDatabase("careseeds");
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

/** The care columns and the catalog version of the species with this Latin name. */
async function careOf(db: Db, latin: string) {
  const r = await db.admin.query<{
    difficulty: number | null;
    watering_hint: string | null;
    substrate: string | null;
    dormancy_from: string | null;
    dormancy_until: string | null;
    version: number;
  }>(
    `select difficulty, watering_hint, substrate, dormancy_from, dormancy_until, version
       from species where latin_name = $1`,
    [latin],
  );
  const row = r.rows[0];
  if (!row) throw new Error(`no species ${latin}`);
  return row;
}

/** The provenance rows of one species, in the order of the field name. */
async function provenanceOf(db: Db, latin: string) {
  const r = await db.admin.query<{
    field: string;
    version: number;
    value: string;
    origin: string;
    source: string;
    link: string;
    license: string;
    retrieved_on: string;
  }>(
    `select p.field, p.version, p.value, p.origin, p.source, p.link, p.license, p.retrieved_on::text
       from catalog_field_provenance p join species s on s.id = p.species_id
      where s.latin_name = $1
        and p.field in ('difficulty', 'watering_hint', 'substrate', 'dormancy')
      order by p.field, p.version`,
    [latin],
  );
  return r.rows;
}

async function historyNames(db: Db): Promise<string[]> {
  const r = await db.admin.query<{ name: string }>(
    "select name from catalog_seed_history order by name",
  );
  return r.rows.map((row) => row.name);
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

const monsteraV = (extra: Record<string, unknown> = {}) =>
  vFile("V001__start-list.json", [
    species("Monstera deliciosa", 2_000_000, { synonyms: ["Philodendron pertusum"], ...extra }),
  ]);

describe("US-BES-12 FR-BES-30 care seeds: the fill of unknown values", () => {
  it("FR-BES-30 a sourced difficulty fills an unknown difficulty and writes one provenance row with the source, link, license and day", async () => {
    const db = await freshDb();
    try {
      await applySeeds(
        db.owner,
        [
          monsteraV(),
          cFile("C001__most-kept-40.json", [care("Monstera deliciosa", { difficulty: 1 })]),
        ],
        db.operator,
        TODAY,
      );
      expect((await careOf(db, "Monstera deliciosa")).difficulty).toBe(1);
      expect(await provenanceOf(db, "Monstera deliciosa")).toEqual([
        {
          field: "difficulty",
          version: 2,
          value: "1",
          origin: "source",
          source: "wikipedia",
          link: WIKI,
          license: "CC-BY-SA-4.0",
          retrieved_on: "2026-12-01",
        },
      ]);
      expect(await historyNames(db)).toEqual(["C001__most-kept-40.json", "V001__start-list.json"]);
    } finally {
      await db.drop();
    }
  });

  it("FR-BES-30 a value that is set already stays, gets no provenance row and is listed as kept", async () => {
    const db = await freshDb();
    try {
      const reports = await applySeeds(
        db.owner,
        [
          monsteraV(),
          cFile("C001__a.json", [care("Monstera deliciosa", { difficulty: 1 })]),
          cFile("C002__b.json", [
            care("Monstera deliciosa", { difficulty: 3, substrate: "Loose, peaty mix." }),
          ]),
        ],
        db.operator,
        TODAY,
      );
      const second = reports.find((r) => r.name === "C002__b.json");
      expect(second?.kept).toEqual(["Monstera deliciosa: difficulty"]);
      expect(second?.set).toBe(1);
      const care1 = await careOf(db, "Monstera deliciosa");
      expect(care1.difficulty).toBe(1);
      expect(care1.substrate).toBe("Loose, peaty mix.");
      const fields = (await provenanceOf(db, "Monstera deliciosa")).map((p) => p.field);
      expect(fields).toEqual(["difficulty", "substrate"]);
    } finally {
      await db.drop();
    }
  });

  it("FR-BES-30 dormancy from and until are set together, and a set dormancy changes in neither part", async () => {
    const db = await freshDb();
    try {
      await applySeeds(
        db.owner,
        [
          monsteraV(),
          cFile("C001__a.json", [
            care("Monstera deliciosa", { dormancy: { from: "11-01", until: "02-28" } }),
          ]),
          cFile("C002__b.json", [
            care("Monstera deliciosa", { dormancy: { from: "03-01", until: "05-31" } }),
          ]),
        ],
        db.operator,
        TODAY,
      );
      const after = await careOf(db, "Monstera deliciosa");
      expect([after.dormancy_from, after.dormancy_until]).toEqual(["11-01", "02-28"]);
      const provenance = await provenanceOf(db, "Monstera deliciosa");
      expect(provenance.map((p) => [p.field, p.value])).toEqual([["dormancy", "11-01/02-28"]]);
    } finally {
      await db.drop();
    }
  });

  it("FR-BES-30 a row whose latin matches no approved entry is skipped and reported; the other rows apply", async () => {
    const db = await freshDb();
    try {
      const reports = await applySeeds(
        db.owner,
        [
          monsteraV(),
          cFile("C001__a.json", [
            care("Aloe vera", { difficulty: 1 }),
            care("Monstera deliciosa", { wateringHint: "Water when the top soil is dry." }),
          ]),
        ],
        db.operator,
        TODAY,
      );
      const report = reports.find((r) => r.name === "C001__a.json");
      expect(report?.skipped).toEqual(["Aloe vera"]);
      expect(report?.state).toBe("applied");
      expect((await careOf(db, "Monstera deliciosa")).watering_hint).toBe(
        "Water when the top soil is dry.",
      );
    } finally {
      await db.drop();
    }
  });

  it("FR-BES-30 a latin that is the synonym of one entry fills that entry (FR-BES-29 matching)", async () => {
    const db = await freshDb();
    try {
      await applySeeds(
        db.owner,
        [
          monsteraV(),
          cFile("C001__a.json", [
            care(
              "Philodendron pertusum",
              { difficulty: 2 },
              { difficulty: src("wikipedia", WIKI) },
            ),
          ]),
        ],
        db.operator,
        TODAY,
      );
      expect((await careOf(db, "Monstera deliciosa")).difficulty).toBe(2);
    } finally {
      await db.drop();
    }
  });

  it("FR-BES-30 a latin that matches two entries is skipped and reported, and nothing is written for it", async () => {
    const db = await freshDb();
    try {
      const reports = await applySeeds(
        db.owner,
        [
          vFile("V001__start-list.json", [
            species("Alpha beta", 2_000_001, { synonyms: ["Gamma delta"] }),
            species("Cc dd", 2_000_002, { synonyms: ["Gamma delta"] }),
          ]),
          cFile("C001__a.json", [care("Gamma delta", { difficulty: 3 })]),
        ],
        db.operator,
        TODAY,
      );
      const report = reports.find((r) => r.name === "C001__a.json");
      expect(report?.ambiguous).toEqual(["Gamma delta"]);
      expect((await careOf(db, "Alpha beta")).difficulty).toBeNull();
      expect((await careOf(db, "Cc dd")).difficulty).toBeNull();
    } finally {
      await db.drop();
    }
  });

  it("FR-BES-30 two rows of one file that name one entry, by its Latin name and by a synonym, report the second as a duplicate and write nothing for it", async () => {
    const db = await freshDb();
    try {
      const reports = await applySeeds(
        db.owner,
        [
          monsteraV(),
          cFile("C001__a.json", [
            care("Monstera deliciosa", { difficulty: 1 }),
            care("Philodendron pertusum", { substrate: "Loose, peaty mix." }),
          ]),
        ],
        db.operator,
        TODAY,
      );
      const report = reports.find((r) => r.name === "C001__a.json");
      expect(report?.duplicate).toEqual(["Philodendron pertusum"]);
      expect(report?.kept).toEqual([]);
      expect(report?.set).toBe(1);
      const after = await careOf(db, "Monstera deliciosa");
      expect(after.substrate).toBeNull();
      expect(after.version).toBe(2);
      const fields = (await provenanceOf(db, "Monstera deliciosa")).map((p) => p.field);
      expect(fields).toEqual(["difficulty"]);
    } finally {
      await db.drop();
    }
  });

  it("FR-BES-30 a care file with a genus-only latin is refused by the check: nothing is written", async () => {
    const db = await freshDb();
    try {
      const refused = await refusedWith(
        applySeeds(
          db.owner,
          [
            monsteraV(),
            cFile("C001__a.json", [
              care("Monstera", { difficulty: 1 }),
              care("Monstera deliciosa", { substrate: "Bark." }),
            ]),
          ],
          db.operator,
          TODAY,
        ),
      );
      expect(refused).toEqual(["name"]);
      // The whole folder is refused before the first write: no seed is in the history and no entry exists.
      expect(await historyNames(db)).toEqual([]);
      const species = await db.admin.query("select id from species");
      expect(species.rows).toEqual([]);
    } finally {
      await db.drop();
    }
  });

  it("FR-BES-30 the V seeds apply first and the C seeds after them, in the order of their version", async () => {
    const db = await freshDb();
    try {
      const reports = await applySeeds(
        db.owner,
        [
          cFile("C002__b.json", [care("Monstera deliciosa", { substrate: "Bark and peat." })]),
          cFile("C001__a.json", [care("Monstera deliciosa", { difficulty: 1 })]),
          monsteraV(),
        ],
        db.operator,
        TODAY,
      );
      expect(reports.map((r) => r.name)).toEqual([
        "V001__start-list.json",
        "C001__a.json",
        "C002__b.json",
      ]);
      // C001 can fill Monstera only because V001 wrote it first.
      expect((await careOf(db, "Monstera deliciosa")).difficulty).toBe(1);
    } finally {
      await db.drop();
    }
  });

  it("US-BES-12 FR-BES-30 the version of an entry rises once per care file that sets a value of it", async () => {
    const db = await freshDb();
    try {
      await applySeeds(
        db.owner,
        [
          monsteraV(),
          cFile("C001__a.json", [
            care("Monstera deliciosa", {
              difficulty: 1,
              substrate: "Bark and peat.",
              dormancy: { from: "11-01", until: "02-28" },
            }),
          ]),
        ],
        db.operator,
        TODAY,
      );
      expect((await careOf(db, "Monstera deliciosa")).version).toBe(2);
      const versions = new Set(
        (await provenanceOf(db, "Monstera deliciosa")).map((p) => p.version),
      );
      expect([...versions]).toEqual([2]);
    } finally {
      await db.drop();
    }
  });

  it("US-BES-12 FR-BES-30 a second start changes nothing: the file is unchanged and no row is written again", async () => {
    const db = await freshDb();
    try {
      const files = [
        monsteraV(),
        cFile("C001__a.json", [care("Monstera deliciosa", { difficulty: 1 })]),
      ];
      await applySeeds(db.owner, files, db.operator, TODAY);
      const before = await provenanceOf(db, "Monstera deliciosa");
      const reports = await applySeeds(db.owner, files, db.operator, TODAY);
      expect(reports.find((r) => r.name === "C001__a.json")?.state).toBe("unchanged");
      expect(await provenanceOf(db, "Monstera deliciosa")).toEqual(before);
      expect((await careOf(db, "Monstera deliciosa")).version).toBe(2);
    } finally {
      await db.drop();
    }
  });

  it("US-BES-12 FR-BES-30 a changed applied care file refuses the start and names the file", async () => {
    const db = await freshDb();
    try {
      await applySeeds(
        db.owner,
        [monsteraV(), cFile("C001__a.json", [care("Monstera deliciosa", { difficulty: 1 })])],
        db.operator,
        TODAY,
      );
      const changed = cFile("C001__a.json", [care("Monstera deliciosa", { difficulty: 2 })]);
      expect(
        await refusedWith(applySeeds(db.owner, [monsteraV(), changed], db.operator, TODAY)),
      ).toEqual(["history"]);
    } finally {
      await db.drop();
    }
  });

  it("US-BES-12 FR-BES-30 a missing applied care file and a new care file below an applied one refuse the start", async () => {
    const db = await freshDb();
    try {
      await applySeeds(
        db.owner,
        [monsteraV(), cFile("C002__b.json", [care("Monstera deliciosa", { difficulty: 1 })])],
        db.operator,
        TODAY,
      );
      expect(await refusedWith(applySeeds(db.owner, [monsteraV()], db.operator, TODAY))).toEqual([
        "history",
      ]);
      const below = cFile("C001__a.json", [care("Monstera deliciosa", { substrate: "Bark." })]);
      expect(
        await refusedWith(
          applySeeds(
            db.owner,
            [
              monsteraV(),
              below,
              cFile("C002__b.json", [care("Monstera deliciosa", { difficulty: 1 })]),
            ],
            db.operator,
            TODAY,
          ),
        ),
      ).toEqual(["order"]);
    } finally {
      await db.drop();
    }
  });

  it("US-BES-12 FR-BES-30 a row that fails to write leaves nothing of its care file in the database", async () => {
    const db = await freshDb();
    // A test trigger refuses the provenance row of a substrate: the second value of the file fails after the first is set.
    await db.owner.query(
      `create function care_test_refuse() returns trigger language plpgsql as $$
       begin if new.field = 'substrate' then raise exception 'care test refusal'; end if; return new; end $$`,
    );
    await db.owner.query(
      "create trigger care_test_refuse before insert on catalog_field_provenance for each row execute function care_test_refuse()",
    );
    try {
      await applySeeds(db.owner, [monsteraV()], db.operator, TODAY);
      await expect(
        applySeeds(
          db.owner,
          [
            monsteraV(),
            cFile("C001__a.json", [
              care("Monstera deliciosa", { difficulty: 1, substrate: "Bark and peat." }),
            ]),
          ],
          db.operator,
          TODAY,
        ),
      ).rejects.toThrow(/care test refusal/u);
      const after = await careOf(db, "Monstera deliciosa");
      expect(after.difficulty).toBeNull();
      expect(after.substrate).toBeNull();
      expect(after.version).toBe(1);
      expect(await historyNames(db)).toEqual(["V001__start-list.json"]);
    } finally {
      await db.owner.query("drop trigger if exists care_test_refuse on catalog_field_provenance");
      await db.owner.query("drop function if exists care_test_refuse()");
      await db.drop();
    }
  });

  it("US-BES-12 FR-BES-30 CATALOG_SEED=off skips the care seeds, unset runs them with the V seeds", async () => {
    const db = await freshDb();
    const dir = mkdtempSync(join(tmpdir(), "care-seeds-"));
    try {
      writeFileSync(
        join(dir, "V001__start-list.json"),
        JSON.stringify({ format: 1, rows: [species("Monstera deliciosa", 2_000_000)] }),
      );
      writeFileSync(
        join(dir, "C001__a.json"),
        JSON.stringify({
          format: 1,
          kind: "care",
          rows: [care("Monstera deliciosa", { difficulty: 1 })],
        }),
      );
      expect(await startSeeds(db.owner, dir, { CATALOG_SEED: "off" }, new Date(TODAY))).toBeNull();
      expect(await historyNames(db)).toEqual([]);
      const reports = await startSeeds(db.owner, dir, {}, new Date(TODAY));
      expect(reports?.map((r) => r.name)).toEqual(["V001__start-list.json", "C001__a.json"]);
      expect((await careOf(db, "Monstera deliciosa")).difficulty).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await db.drop();
    }
  });
});
