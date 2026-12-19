import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withAccount, migrate, openOwnerPool } from "../../kernel/index.ts";
import { assignRole, createFixtureSpecimenOf, deleteAccountsWithCatalog } from "../../fixtures.ts";
import { archiveFixtureSpecimen, speciesWithCaught } from "../../fixtures-caught-species.ts";
import { ReviewPostgres } from "../index.ts";
import { SpeciesPostgres, type SpeciesName, type SpeciesValues } from "./species.ts";
import type { SpeciesSearchOptions } from "@pflanzendex/core";

// FR-BES-24: the catalog and the search page over all species by a keyset on (latin name, id), and the filters difficulty,
// own and uncaught run in SQL (real PostgreSQL, `make db-up`). Tenant isolation of `own` and `uncaught`: P-04, P-05.
let pool: Pool;
let species: SpeciesPostgres;
const [anna, ben, operator] = [randomUUID(), randomUUID(), randomUUID()];
const run = randomUUID().slice(0, 8);
// A two-letter suffix per species keeps the Latin names unique and letters only (the name rule of the catalog).
const suffix = (i: number) => String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26));

const values = (latinName: string, extra: Partial<SpeciesValues> = {}): SpeciesValues => ({
  latinName,
  genus: latinName.split(" ")[0] ?? latinName,
  epithet: latinName.split(" ")[1] ?? null,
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
];
const create = async (
  user: string,
  term: string,
  i: number,
  extra: Partial<SpeciesValues> = {},
) => {
  const w = values(`${term}${suffix(i)} sp`, extra);
  const r = await species.create(user, w, names(w));
  if (r.kind !== "fresh") throw new Error("Dublette");
  return r.value;
};
/** The operator approves the proposal: everybody sees the species, and the creator still owns it. */
async function approve(speciesId: string) {
  const v = await withAccount(pool, operator, (c) =>
    c.query<{ id: string }>("select id from review_case where object_id = $1", [speciesId]),
  );
  const r = await new ReviewPostgres(pool).decide(operator, v.rows[0]?.id ?? "", "reviewed", null);
  if (!r) throw new Error("Approval failed");
}
/** Every page of a search, following `after` the way a client does. */
async function pagesOf(user: string, norm: string | null, options: SpeciesSearchOptions = {}) {
  const pages = [];
  let after: SpeciesSearchOptions["after"];
  for (let guard = 0; guard < 20; guard++) {
    const page = await species.search(user, norm, { ...options, ...(after ? { after } : {}) });
    pages.push(page);
    const last = page.species.at(-1);
    if (!page.more || !last) return pages;
    after = { latinName: last.latinName, id: last.id };
  }
  throw new Error("The search did not end");
}
const idsOf = (pages: Awaited<ReturnType<typeof pagesOf>>) =>
  pages.flatMap((p) => p.species.map((s) => s.id));

beforeAll(async () => {
  pool = openOwnerPool();
  await migrate(pool);
  species = speciesWithCaught(pool);
  for (const id of [anna, ben, operator])
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  await assignRole(pool, operator, "operator");
});
afterAll(async () => {
  await deleteAccountsWithCatalog([anna, ben, operator]);
  await pool.end();
});

describe("FR-BES-24 keyset paging of the species search", () => {
  it("FR-BES-24 the pages hold 50 species, follow the order of the Latin name and give every species once", async () => {
    const term = `Pagea${run}`;
    const made = [];
    for (let i = 0; i < 120; i++) made.push((await create(anna, term, i)).id);
    const pages = await pagesOf(anna, term.toLowerCase());
    expect(pages.map((p) => p.species.length)).toEqual([50, 50, 20]);
    expect(pages.map((p) => p.more)).toEqual([true, true, false]);
    const found = pages.flatMap((p) => p.species);
    expect(found.map((s) => s.latinName)).toEqual(found.map((s) => s.latinName).sort());
    expect([...idsOf(pages)].sort()).toEqual([...made].sort());
  });

  it("FR-BES-24 exactly 100 species give two full pages and no third (the last page says more=false)", async () => {
    const term = `Pageb${run}`;
    for (let i = 0; i < 100; i++) await create(anna, term, i);
    const pages = await pagesOf(anna, term.toLowerCase());
    expect(pages.map((p) => [p.species.length, p.more])).toEqual([
      [50, true],
      [50, false],
    ]);
  });

  it("FR-BES-24 the list without a term pages as well: the cursor starts after the given species", async () => {
    const term = `Pagec${run}`;
    for (let i = 0; i < 3; i++) await create(anna, term, i);
    const first = await species.search(anna, null, {});
    const last = first.species.at(-1);
    if (!last) throw new Error("The catalog is empty");
    const second = await species.search(anna, null, {
      after: { latinName: last.latinName, id: last.id },
    });
    const inFirst = new Set(first.species.map((s) => s.id));
    expect(second.species.some((s) => inFirst.has(s.id))).toBe(false);
    const sorted = second.species.map((s) => s.latinName);
    expect(sorted).toEqual([...sorted].sort());
    expect(sorted.every((n) => n >= last.latinName)).toBe(true);
  });

  it("FR-BES-24 a species added between two parts neither repeats nor skips another one", async () => {
    const term = `Paged${run}`;
    for (let i = 0; i < 60; i++) await create(anna, term, 2 * i + 1);
    const first = await species.search(anna, term.toLowerCase());
    const last = first.species.at(-1);
    if (!last) throw new Error("No hit");
    // A species that sorts before the cursor: the second part must not show it, and must not skip one either.
    await create(anna, term, 0);
    const second = await species.search(anna, term.toLowerCase(), {
      after: { latinName: last.latinName, id: last.id },
    });
    expect(second.species).toHaveLength(10);
    expect(second.more).toBe(false);
    const firstIds = new Set(first.species.map((s) => s.id));
    expect(second.species.some((s) => firstIds.has(s.id))).toBe(false);
  });

  it("FR-BES-24 a species with the Latin name of the cursor is not repeated: the keyset ends on the ID", async () => {
    const term = `Pagee${run}`;
    const w = values(`${term} sp`);
    const twins = [];
    for (let i = 0; i < 3; i++) {
      const r = await species.create(anna, { ...w, cultivar: `Form ${i}` }, names(w));
      if (r.kind === "fresh") twins.push(r.value);
    }
    const all = (await species.search(anna, term.toLowerCase())).species;
    const [one] = all;
    if (!one) throw new Error("No hit");
    const rest = await species.search(anna, term.toLowerCase(), {
      after: { latinName: one.latinName, id: one.id },
    });
    expect(rest.species.map((s) => s.id)).toEqual(all.slice(1).map((s) => s.id));
    expect(twins.length).toBeGreaterThan(0);
  });
});

describe("FR-BES-24 the filters run on the server over all species", () => {
  it("FR-BES-24 difficulty keeps only the species of that difficulty and counts more over them", async () => {
    const term = `Filtd${run}`;
    for (let i = 0; i < 55; i++) await create(anna, term, i, { difficulty: 2 });
    for (let i = 55; i < 60; i++) await create(anna, term, i, { difficulty: 3 });
    const easy = await pagesOf(anna, term.toLowerCase(), { difficulty: 1 });
    expect(idsOf(easy)).toEqual([]);
    const middle = await pagesOf(anna, term.toLowerCase(), { difficulty: 2 });
    expect(middle.map((p) => [p.species.length, p.more])).toEqual([
      [50, true],
      [5, false],
    ]);
    expect(middle.flatMap((p) => p.species).every((s) => s.difficulty === 2)).toBe(true);
    const hard = await pagesOf(anna, term.toLowerCase(), { difficulty: 3 });
    expect(idsOf(hard)).toHaveLength(5);
  });

  it("FR-BES-24 own keeps the proposals and the approved species of the account, never those of another account", async () => {
    const term = `Filto${run}`;
    const mine = await create(anna, term, 0);
    const approved = await create(anna, term, 1);
    await approve(approved.id);
    const theirs = await create(ben, term, 2);
    const forAnna = await species.search(anna, term.toLowerCase(), { own: true });
    expect(forAnna.species.map((s) => s.id).sort()).toEqual([mine.id, approved.id].sort());
    expect(forAnna.species.every((s) => s.own)).toBe(true);
    const forBen = await species.search(ben, term.toLowerCase(), { own: true });
    expect(forBen.species.map((s) => s.id)).toEqual([theirs.id]);
    // Without the filter ben also sees the approved species of anna, but never her open proposal.
    const plainBen = (await species.search(ben, term.toLowerCase())).species.map((s) => s.id);
    expect(plainBen.sort()).toEqual([approved.id, theirs.id].sort());
    expect(await species.search(operator, term.toLowerCase(), { own: true })).toEqual({
      species: [],
      more: false,
    });
  });

  it("FR-BES-24 own pages by itself: the list of an account that holds 60 species comes in two parts", async () => {
    const term = `Filtp${run}`;
    for (let i = 0; i < 60; i++) await create(ben, term, i);
    const pages = await pagesOf(ben, null, { own: true });
    const own = idsOf(pages);
    expect(own.length).toBeGreaterThanOrEqual(60);
    expect(pages[0]?.more).toBe(true);
    expect(await pagesOf(operator, null, { own: true })).toEqual([{ species: [], more: false }]);
  });

  it("FR-BES-24 uncaught leaves out the species with a specimen of the account and shows it again when archived", async () => {
    const term = `Filtu${run}`;
    const caught = await create(anna, term, 0);
    const free = await create(anna, term, 1);
    const specimen = await createFixtureSpecimenOf(pool, anna, caught.id, "Gefangen");
    const uncaught = async () =>
      (await species.search(anna, term.toLowerCase(), { uncaught: true })).species.map((s) => s.id);
    expect(await uncaught()).toEqual([free.id]);
    await archiveFixtureSpecimen(pool, anna, specimen);
    expect((await uncaught()).sort()).toEqual([caught.id, free.id].sort());
  });

  it("FR-BES-24 a search with uncaught but without the port of the collection is refused, not answered unfiltered (P-10)", async () => {
    await expect(new SpeciesPostgres(pool).search(anna, null, { uncaught: true })).rejects.toThrow(
      "needs the port CaughtSpecies",
    );
  });

  it("FR-BES-24 uncaught reads only the specimens of the account: another account's specimen never hides a species (P-04)", async () => {
    const term = `Filtx${run}`;
    const shared = await create(anna, term, 0);
    await approve(shared.id);
    await createFixtureSpecimenOf(pool, ben, shared.id, "Bens Pflanze");
    const forAnna = await species.search(anna, term.toLowerCase(), { uncaught: true });
    expect(forAnna.species.map((s) => s.id)).toEqual([shared.id]);
    const forBen = await species.search(ben, term.toLowerCase(), { uncaught: true });
    expect(forBen.species).toEqual([]);
    // The filters combine: anna owns the species and has not caught it.
    const both = await species.search(anna, term.toLowerCase(), { uncaught: true, own: true });
    expect(both.species.map((s) => s.id)).toEqual([shared.id]);
  });
});
