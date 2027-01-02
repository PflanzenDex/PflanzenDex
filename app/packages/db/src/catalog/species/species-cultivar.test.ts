import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withAccount, migrate, openFixturePool, openOwnerPool } from "../../kernel/index.ts";
import { assignRole, createFixtureSpecimenOf, deleteAccountsWithCatalog } from "../../fixtures.ts";
import { speciesWithCaught } from "../../fixtures-caught-species.ts";
import { ReviewPostgres } from "../index.ts";
import type { SpeciesName, SpeciesPostgres, SpeciesValues } from "./species.ts";

// US-VAR-01, US-VAR-02, FR-VAR-01: the link of a cultivar entry to its species, its aliases and what counts as caught
// (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool;
let species: SpeciesPostgres;
let review: ReviewPostgres;
const [anna, ben, operator] = [randomUUID(), randomUUID(), randomUUID()];
const run = randomUUID().slice(0, 8);
const genus = `Monstera${run}`;
const speciesName = `${genus} deliciosa`;
const alias = `Mint ${run}`;

const values = (latinName: string, extra: Partial<SpeciesValues> = {}): SpeciesValues => ({
  latinName,
  genus,
  epithet: "deliciosa",
  cultivar: null,
  germanName: null,
  englishName: null,
  synonyms: [],
  familyGerman: null,
  familyLatin: null,
  difficulty: 1,
  standardLevel: 2,
  lightDemandLux: 15000,
  softLeaf: false,
  dormancyFrom: null,
  dormancyUntil: null,
  locationHint: null,
  growthMeasure: "height",
  etiolationSigns: "Triebe werden lang und dünn.",
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: "Kompakter Wuchs.",
  botanicalStory: null,
  source: null,
  ...extra,
});
const names = (w: SpeciesValues): SpeciesName[] => [
  { field: "latin", display: w.latinName, norm: w.latinName.toLowerCase() },
  ...w.synonyms.map((s) => ({ field: "synonym" as const, display: s, norm: s.toLowerCase() })),
];
const create = async (w: SpeciesValues) => {
  const r = await species.create(anna, w, names(w));
  if (r.kind !== "fresh") throw new Error("Dublette");
  return r.value;
};
const cultivar = (name: string, synonyms: string[] = []) =>
  create(values(`${speciesName} '${name}'`, { cultivar: name, synonyms }));
const caseOf = async (speciesId: string) => {
  const r = await withAccount(pool, operator, (c) =>
    c.query<{ id: string }>("select id from review_case where object_id = $1", [speciesId]),
  );
  return r.rows[0]?.id ?? "";
};
const approve = async (s: { id: string; latinName: string }, parentId: string | null) =>
  review.approve(operator, await caseOf(s.id), s.latinName.toLowerCase(), parentId);

let parent: { id: string; latinName: string };

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  species = speciesWithCaught(pool);
  review = new ReviewPostgres(pool);
  for (const id of [anna, ben, operator])
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  await assignRole(pool, operator, "operator");
  parent = await create(values(speciesName, { familyLatin: "Araceae", familyGerman: "Aronstab" }));
  await approve(parent, null);
});
afterAll(async () => {
  await deleteAccountsWithCatalog([anna, ben, operator]);
  await admin.end();
  await pool.end();
});

describe("US-VAR-01 the approved cultivar and its species", () => {
  it("US-VAR-01 approval links the cultivar; the read names the species, the aliases and the species family", async () => {
    const s = await cultivar("Albo", [alias]);
    expect(await approve(s, parent.id)).toMatchObject({ status: "reviewed" });
    expect(await species.find(ben, s.id)).toMatchObject({
      parentSpecies: { id: parent.id, latinName: parent.latinName },
      tradeNames: [alias],
      familyLatin: "Araceae",
      familyGerman: "Aronstab",
      reviewStatus: "reviewed",
    });
    expect(await species.find(ben, parent.id)).toMatchObject({
      parentSpecies: null,
      tradeNames: [],
    });
  });

  it("US-VAR-01 the search reports an alias of a cultivar as trade name; a synonym of a species stays one", async () => {
    const s = await cultivar("Aurea", [`Gold ${run}`]);
    await approve(s, parent.id);
    await admin.query(
      "insert into species_name (species_id, field, display, norm) values ($1, 'trade', $2, $3)",
      [s.id, `Sunny ${run}`, `sunny ${run}`],
    );
    for (const name of [`Gold ${run}`, `Sunny ${run}`]) {
      const found = await species.search(ben, name.toLowerCase());
      expect(found.species.map((x) => x.hit)).toEqual([{ field: "trade", display: name }]);
    }
    const plain = await create(values(`${genus} obliqua`, { synonyms: [`Holey ${run}`] }));
    const found = await species.search(anna, `holey ${run}`);
    expect(found.species.map((x) => [x.id, x.hit?.field])).toEqual([[plain.id, "synonym"]]);
  });

  it("US-VAR-01 refuses the approval when the species is not approved, with nothing decided or linked", async () => {
    const open = await create(values(`${genus} adansonii`));
    const s = await cultivar("Variegata");
    expect(await approve(s, open.id)).toEqual({ parentGone: true });
    expect(await species.find(anna, s.id)).toMatchObject({
      reviewStatus: "proposal",
      parentSpecies: null,
    });
  });

  it("US-VAR-01 P-04 a keeper cannot link a cultivar, only a reviewer", async () => {
    const s = await cultivar("Marmorata");
    const caseId = await caseOf(s.id);
    const r = await withAccount(pool, anna, (c) =>
      c.query<{ linked: boolean }>("select catalog_link_parent($1, $2) as linked", [
        caseId,
        parent.id,
      ]),
    );
    expect(r.rows[0]?.linked).toBe(false);
    expect(await species.find(anna, s.id)).toMatchObject({ parentSpecies: null });
  });

  it("US-VAR-01 a cultivar entry that gets another name loses the link", async () => {
    const s = await cultivar("Creme");
    await approve(s, parent.id);
    await admin.query("update species set latin_name = $2, cultivar = null where id = $1", [
      s.id,
      `${genus} creme`,
    ]);
    expect(await species.find(ben, s.id)).toMatchObject({ parentSpecies: null, tradeNames: [] });
  });

  it("US-VAR-01 the read lists the source of each trade name that has one, ordered by name; a name without a source is not listed; a species that is no cultivar lists none", async () => {
    const s = await cultivar("Sorte");
    await approve(s, parent.id);
    const sourced = (name: string, source: string) =>
      admin.query(
        `insert into species_name (species_id, field, display, norm, source, link, license, retrieved_on)
         values ($1, 'trade', $2, $3, $4, $5, 'CC0-1.0', '2026-12-01')`,
        [s.id, name, name.toLowerCase(), source, `https://example.org/${source}`],
      );
    await sourced(`Beta ${run}`, "garden");
    await sourced(`Alfa ${run}`, "shop");
    await admin.query(
      "insert into species_name (species_id, field, display, norm) values ($1, 'trade', $2, $3)",
      [s.id, `Gamma ${run}`, `gamma ${run}`],
    );
    expect(await species.find(ben, s.id)).toMatchObject({
      tradeNames: [`Alfa ${run}`, `Beta ${run}`, `Gamma ${run}`],
      tradeNameSources: [
        {
          name: `Alfa ${run}`,
          source: "shop",
          link: "https://example.org/shop",
          license: "CC0-1.0",
          retrievedOn: "2026-12-01",
        },
        {
          name: `Beta ${run}`,
          source: "garden",
          link: "https://example.org/garden",
          license: "CC0-1.0",
          retrievedOn: "2026-12-01",
        },
      ],
    });
    const plain = await create(values(`${genus} tristis`));
    await admin.query(
      `insert into species_name (species_id, field, display, norm, source, link, license, retrieved_on)
       values ($1, 'trade', $2, $3, 'shop', 'https://example.org/shop', 'CC0-1.0', '2026-12-01')`,
      [plain.id, `Delta ${run}`, `delta ${run}`],
    );
    expect(await species.find(anna, plain.id)).toMatchObject({
      tradeNames: [],
      tradeNameSources: [],
    });
  });
});

describe("US-VAR-02 a specimen of a cultivar counts for its species", () => {
  it("US-VAR-02 the species is caught for the filter uncaught and for the names a keeper holds", async () => {
    const s = await cultivar("Panda");
    await approve(s, parent.id);
    const uncaught = async (who: string) =>
      (await species.search(who, speciesName.toLowerCase(), { uncaught: true })).species.map(
        (x) => x.id,
      );
    expect(await uncaught(ben)).toContain(parent.id);
    await createFixtureSpecimenOf(pool, ben, s.id, "Bens Panda");
    expect(await uncaught(ben)).not.toContain(parent.id);
    expect(await uncaught(anna)).toContain(parent.id);
    expect([...(await species.latinNamesOf(ben, [s.id]))].sort()).toEqual(
      [parent.latinName, s.latinName].sort(),
    );
  });
});
