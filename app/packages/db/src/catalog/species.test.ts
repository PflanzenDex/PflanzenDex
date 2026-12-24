import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withAccount, migrate, openOwnerPool, openFixturePool } from "../kernel/index.ts";
import { findSchemaViolations } from "../schema-check.ts";
import { assignRole } from "../fixtures.ts";
import { SpeciesPostgres, ReviewPostgres } from "./index.ts";
import type { SpeciesName, SpeciesValues } from "./species/species.ts";

// US-BES-01, FR-BES-02, FR-BES-11, E-02: species catalog with private proposals (real PostgreSQL, `make db-up`).
let pool: Pool;
// Deliberate cross-tenant cleanup/observation of FORCE-d tables: needs the superuser, the suite owner is under row security (#294).
let admin: Pool;
let species: SpeciesPostgres;
const [anna, ben, operator] = [randomUUID(), randomUUID(), randomUUID()];
const all = [anna, ben, operator];

const values = (name: string, extra: Partial<SpeciesValues> = {}): SpeciesValues => ({
  latinName: name,
  genus: name.split(" ")[0] ?? name,
  epithet: name.split(" ")[1] ?? null,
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
const norm = (s: string) => s.toLowerCase();
const names = (w: SpeciesValues): SpeciesName[] => [
  { field: "latin", display: w.latinName, norm: norm(w.latinName) },
  ...(w.germanName
    ? [{ field: "german" as const, display: w.germanName, norm: norm(w.germanName) }]
    : []),
  ...w.synonyms.map((s) => ({ field: "synonym" as const, display: s, norm: norm(s) })),
];
// Unique names per run, so repeated runs do not see each other as duplicates.
const run = randomUUID().slice(0, 8);
const name = (base: string) => `${base}${run}`;

const create = async (user: string, w: SpeciesValues) => {
  const r = await species.create(user, w, names(w));
  if (r.kind !== "fresh") throw new Error("Dublette");
  return r.value;
};
/** The operator decides on the review case (TE-08); the UI for it follows with BES-10. */
async function approve(speciesId: string) {
  // The operator finds the case via the review list (reviewers read all cases, metadata only).
  const v = await withAccount(pool, operator, (c) =>
    c.query<{ id: string }>("select id from review_case where object_id = $1", [speciesId]),
  );
  const r = await new ReviewPostgres(pool).decide(operator, v.rows[0]?.id ?? "", "reviewed", null);
  if (!r) throw new Error("Approval failed");
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  species = new SpeciesPostgres(pool);
  for (const id of all)
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  await assignRole(pool, operator, "operator");
});
afterAll(async () => {
  await admin.query(
    "delete from species where id in (select object_id from review_case where account_id = any($1))",
    [all],
  );
  await admin.query("delete from account where id = any($1)", [all]);
  await admin.end();
  await pool.end();
});

describe("US-LIC-01 soft-leaf flag of the species", () => {
  it("is stored with the species and read back; the default is false", async () => {
    const soft = await create(anna, values(name("Aloe mollis "), { softLeaf: true }));
    const plain = await create(anna, values(name("Aloe durus ")));
    expect(await species.find(anna, soft.id)).toMatchObject({ softLeaf: true });
    expect(await species.find(anna, plain.id)).toMatchObject({ softLeaf: false });
  });
});

describe("FR-BES-22 leaf length as a growth measure of the species", () => {
  it("a species measured by its leaf length is stored and read back; the database refuses any other growth measure", async () => {
    const leaves = await create(
      anna,
      values(name("Monstera leafy "), { growthMeasure: "leaf_length" }),
    );
    expect(await species.find(anna, leaves.id)).toMatchObject({ growthMeasure: "leaf_length" });
    const stem = values(name("Monstera stem "), {
      growthMeasure: "stem" as SpeciesValues["growthMeasure"],
    });
    await expect(species.create(anna, stem, names(stem))).rejects.toThrow();
  });
});

describe("species catalog: proposal is private (FR-BES-11, P-04, P-05)", () => {
  it("a proposal lands in review status proposal and is visible only to the creator", async () => {
    const a = await create(anna, values(name("Aloe privata ")));
    expect(a).toMatchObject({ reviewStatus: "proposal", createdBy: "user", own: true });
    expect(await species.find(anna, a.id)).toMatchObject({ id: a.id });
    expect(await species.find(ben, a.id)).toBeNull();
    expect(await species.find(operator, a.id)).toBeNull();
    const view = async (n: string) => (await species.search(n, norm(a.latinName))).species;
    expect(await view(anna)).toHaveLength(1);
    expect(await view(ben)).toEqual([]);
  });

  it("the review case hangs on the species and appears in the creator's review list", async () => {
    const a = await create(anna, values(name("Aloe liste ")));
    const r = await withAccount(pool, anna, (c) =>
      c.query("select status, object_kind from review_case where object_id = $1", [a.id]),
    );
    expect(r.rows).toEqual([{ status: "proposal", object_kind: "species" }]);
    const foreign = await withAccount(pool, ben, (c) =>
      c.query("select 1 from review_case where object_id = $1", [a.id]),
    );
    expect(foreign.rowCount).toBe(0);
  });

  it("after approval everyone sees the species, marked; nobody learns the creator via the review list", async () => {
    const a = await create(anna, values(name("Aloe frei ")));
    await approve(a.id);
    expect(await species.find(ben, a.id)).toMatchObject({ reviewStatus: "reviewed", own: false });
    expect(await species.find(anna, a.id)).toMatchObject({ own: true });
    const meta = await withAccount(pool, ben, (c) =>
      c.query("select 1 from review_case where object_id = $1", [a.id]),
    );
    expect(meta.rowCount).toBe(0);
  });

  it("even an operator does not see another's private proposal (approval view follows with BES-10)", async () => {
    const a = await create(anna, values(name("Aloe betreiber ")));
    expect(await species.find(operator, a.id)).toBeNull();
  });
});

describe("species catalog: row rules and triggers in the database", () => {
  it("species and names have enforced row rules; the application cannot change or delete them", async () => {
    const r = await admin.query(
      `select relname, relrowsecurity, relforcerowsecurity from pg_class
        where relname in ('species', 'species_name') order by relname`,
    );
    expect(r.rows).toEqual([
      { relname: "species", relrowsecurity: true, relforcerowsecurity: true },
      { relname: "species_name", relrowsecurity: true, relforcerowsecurity: true },
    ]);
    const a = await create(anna, values(name("Aloe fest ")));
    const update = await withAccount(pool, anna, (c) =>
      c.query("update species set difficulty = 3 where id = $1", [a.id]).catch((e: Error) => e),
    );
    expect(update).toBeInstanceOf(Error);
    await expect(
      withAccount(pool, anna, (c) => c.query("delete from species where id = $1", [a.id])),
    ).rejects.toThrow(/permission denied/);
  });

  it("the schema test reports when a catalog table loses its row rule (exception without account id only with a rule)", async () => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("alter table species no force row level security");
      expect(await findSchemaViolations(client)).toEqual([
        expect.stringContaining("Catalog table species:"),
      ]);
    } finally {
      await client.query("rollback");
      client.release();
    }
  });

  it("a species without its own review case cannot be created (neither without nor with a foreign one)", async () => {
    const foreign = await create(anna, values(name("Aloe fremd ")));
    const insert = (id: string) =>
      withAccount(pool, ben, (c) =>
        c.query(
          `insert into species (id, genus, latin_name, difficulty, standard_level, light_demand_lux,
             growth_measure, etiolation_signs, success_criteria, created_by)
           values ($1, 'X', 'X', 1, 2, 100, 'height', 'v', 'e', 'user')`,
          [id],
        ),
      );
    await expect(insert(randomUUID())).rejects.toThrow();
    await expect(insert(foreign.id)).rejects.toThrow();
  });

  it("a user cannot pose as operator or reviewer (created_by)", async () => {
    const id = randomUUID();
    const w = values(name("Aloe falsch "));
    await expect(
      withAccount(pool, ben, async (c) => {
        await c.query(
          "insert into review_case (account_id, object_kind, object_id, status) values ($1, 'species', $2, 'proposal')",
          [ben, id],
        );
        await c.query(
          `insert into species (id, genus, latin_name, difficulty, standard_level, light_demand_lux,
             growth_measure, etiolation_signs, success_criteria, created_by)
           values ($1, 'X', $2, 1, 2, 100, 'height', 'v', 'e', 'operator')`,
          [id, w.latinName],
        );
      }),
    ).rejects.toThrow(/operator|reviewer/);
  });

  it("required fields and value ranges also apply without the operations (difficulty, level, dormancy as a pair)", async () => {
    for (const w of [
      values(name("Aloe a "), { difficulty: 4 }),
      values(name("Aloe b "), { standardLevel: 1 }),
      values(name("Aloe c "), { dormancyFrom: "11-15" }),
      values(name("Aloe d "), { growthMeasure: "weight" as SpeciesValues["growthMeasure"] }),
    ])
      await expect(species.create(anna, w, names(w))).rejects.toThrow();
  });

  it("if creation fails, nothing remains (no partial state, FR-BES-03)", async () => {
    const w = values(name("Aloe teil "), { difficulty: 9 });
    const before = await admin.query(
      "select count(*)::int as n from review_case where account_id = $1",
      [anna],
    );
    await expect(species.create(anna, w, names(w))).rejects.toThrow();
    const after = await admin.query(
      "select count(*)::int as n from review_case where account_id = $1",
      [anna],
    );
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });
});

describe("species catalog: search and duplicates", () => {
  it("finds via Latin name, German name and synonym and names the hit (Sansevieria -> Dracaena)", async () => {
    const w = values(name("Dracaena trifasciata "), {
      germanName: name("Bogenhanf "),
      synonyms: [name("Sansevieria trifasciata ")],
    });
    const a = await create(anna, w);
    await approve(a.id);
    const t = async (s: string) => (await species.search(ben, norm(s))).species[0]?.hit;
    expect(await t(w.latinName)).toMatchObject({ field: "latin" });
    expect(await t(name("bogenhanf "))).toMatchObject({ field: "german" });
    expect(await t(name("sansevieria trifasciata "))).toMatchObject({
      field: "synonym",
      display: name("Sansevieria trifasciata "),
    });
    expect(
      (await species.search(ben, norm(name("sansevieria trifasciata ")))).species[0]?.synonyms,
    ).toEqual([name("Sansevieria trifasciata ")]);
  });

  it("references the visible species for the same name or synonym and writes nothing", async () => {
    const a = await create(
      anna,
      values(name("Ficus pumila "), { synonyms: [name("Ficus repens ")] }),
    );
    const same = values(name("Ficus pumila "));
    expect(await species.create(anna, same, names(same))).toMatchObject({
      kind: "duplicate",
      value: { id: a.id },
    });
    const overSynonym = values(name("Ficus repens "));
    expect((await species.create(anna, overSynonym, names(overSynonym))).kind).toBe("duplicate");
    // Another user does not see the private proposal and creates their own (no hint about foreign data).
    expect((await species.create(ben, same, names(same))).kind).toBe("fresh");
  });

  it("search characters % and _ are text, not wildcards; empty search lists only what is visible", async () => {
    expect((await species.search(ben, "%")).species).toEqual([]);
    const all = (await species.search(ben, null)).species;
    // "curated" species (the catalog seed) are visible to everyone like "reviewed" ones (row rule "visible").
    expect(all.every((x) => x.own || ["reviewed", "curated"].includes(x.reviewStatus ?? ""))).toBe(
      true,
    );
  });
});

describe("species catalog and review status (TE-08)", () => {
  it("the reviewer decides on the existing case; the species stays unchanged and is then visible to everyone", async () => {
    const a = await create(anna, values(name("Aloe prueft ")));
    const review = new ReviewPostgres(pool);
    const v = await withAccount(pool, anna, (c) =>
      c.query<{ id: string }>("select id from review_case where object_id = $1", [a.id]),
    );
    const id = v.rows[0]?.id ?? "";
    expect(await review.decide(operator, id, "reviewed", null)).toMatchObject({
      status: "reviewed",
    });
    expect(await species.find(ben, a.id)).toMatchObject({
      reviewStatus: "reviewed",
      latinName: a.latinName,
    });
  });

  it("US-POK-03 the taxonomy build reads only approved species without cultivar and epithet-less entries", async () => {
    const approved = await create(anna, values(name("Aloe taxon ")));
    await approve(approved.id);
    const proposal = await create(anna, values(name("Aloe nur-vorschlag ")));
    const cultivar = await create(anna, values(name("Aloe sorte "), { cultivar: "Rot" }));
    await approve(cultivar.id);
    const noEpithet = await create(anna, values(name("Aloe"), { epithet: null }));
    await approve(noEpithet.id);
    const listed = await species.approvedLatinNames();
    expect(listed).toContain(approved.latinName);
    expect(listed).not.toContain(proposal.latinName);
    expect(listed).not.toContain(cultivar.latinName);
    expect(listed).not.toContain(noEpithet.latinName);
  });

  it("US-POK-03 the synonyms of the taxonomy build come from approved species only, by their Latin name", async () => {
    const synonym = name("Aloe altname ");
    const approved = await create(anna, values(name("Aloe mit synonym "), { synonyms: [synonym] }));
    await approve(approved.id);
    const proposal = await create(
      anna,
      values(name("Aloe vorschlag-syn "), { synonyms: [name("Aloe vorschlag-alt ")] }),
    );
    const cultivar = await create(
      anna,
      values(name("Aloe sorte-syn "), { cultivar: "Gelb", synonyms: [name("Aloe sorte-alt ")] }),
    );
    await approve(cultivar.id);
    const synonyms = await species.approvedSynonyms();
    expect(synonyms.get(approved.latinName)).toEqual([synonym]);
    expect(synonyms.has(proposal.latinName)).toBe(false);
    expect(synonyms.has(cultivar.latinName)).toBe(false);
  });

  it("US-BES-10 Q-164 the near-spelling candidates are approved species inside the length window, no proposals", async () => {
    const approved = await create(anna, values(name("Aloe nahe ")));
    await approve(approved.id);
    const proposal = await create(anna, values(name("Aloe nahf ")));
    const key = approved.latinName.toLowerCase();
    const near = await species.latinCandidates(ben, key.length - 2, key.length + 2);
    expect(near.map((c) => c.id)).toContain(approved.id);
    expect(near.map((c) => c.id)).not.toContain(proposal.id);
    const outside = await species.latinCandidates(ben, key.length + 50, key.length + 60);
    expect(outside.map((c) => c.id)).not.toContain(approved.id);
  });

  it("US-POK-01 gives the Pokédex cards facts of approved species only, no proposals and no cultivars", async () => {
    const approved = await create(
      anna,
      values(name("Aloe karte "), {
        germanName: "Kartenaloe",
        difficulty: 3,
        standardLevel: 4,
        familyLatin: "Asphodelaceae",
        familyGerman: "Affodillgew\u00e4chse",
      }),
    );
    await approve(approved.id);
    const proposal = await create(anna, values(name("Aloe karte-vorschlag ")));
    const cultivar = await create(anna, values(name("Aloe karte-sorte "), { cultivar: "Rot" }));
    await approve(cultivar.id);
    const facts = await species.approvedFacts(ben);
    expect(facts).toContainEqual({
      speciesId: approved.id,
      latinName: approved.latinName,
      germanName: "Kartenaloe",
      difficulty: 3,
      lightZone: 4,
      familyLatin: "Asphodelaceae",
      familyGerman: "Affodillgew\u00e4chse",
    });
    const names = facts.map((f) => f.latinName);
    expect(names).not.toContain(proposal.latinName);
    expect(names).not.toContain(cultivar.latinName);
  });

  it("US-POK-01 two approved species with one Latin name: approvedFacts returns them in id order, the same on every read", async () => {
    const latin = name("Aloe doppelt ");
    // Each proposer sees only its own proposal, so the second one is no duplicate for it; the reviewer approves both.
    const first = await create(
      anna,
      values(latin, { germanName: "Erste Aloe", difficulty: 1, standardLevel: 2 }),
    );
    const second = await create(
      ben,
      values(latin, { germanName: "Zweite Aloe", difficulty: 3, standardLevel: 4 }),
    );
    const lower = first.id < second.id ? first : second;
    const higher = lower === first ? second : first;
    // The higher id is approved first: each approval rewrites the row, so the rows lie in the reverse of the id order and
    // a read without ORDER BY would show them the other way round.
    await approve(higher.id);
    await approve(lower.id);
    const expected = [lower, higher].map((s) => ({
      speciesId: s.id,
      latinName: latin,
      germanName: s.germanName,
      difficulty: s.difficulty,
      lightZone: s.standardLevel,
      familyLatin: null,
      familyGerman: null,
    }));
    const read = async () =>
      (await species.approvedFacts(ben)).filter((f) => f.latinName === latin);
    expect(await read()).toEqual(expected);
    expect(await read()).toEqual(expected);
  });

  it("NFR-12 findMany equals find per ID: same order, unknown and foreign private species are null", async () => {
    const mine = await create(anna, values(name("Aloe batch-eigen ")));
    const shared = await create(anna, values(name("Aloe batch-frei ")));
    await approve(shared.id);
    const theirs = await create(ben, values(name("Aloe batch-fremd ")));
    const unknown = randomUUID();
    const ids = [shared.id, theirs.id, mine.id, unknown, shared.id.toUpperCase()];
    for (const user of [anna, ben, operator]) {
      const many = await species.findMany(user, ids);
      expect(many).toEqual(await Promise.all(ids.map((id) => species.find(user, id))));
    }
    const forAnna = await species.findMany(anna, ids);
    expect(forAnna.map((x) => x?.id ?? null)).toEqual([shared.id, null, mine.id, null, shared.id]);
    expect((await species.findMany(ben, ids)).map((x) => x?.id ?? null)).toEqual([
      shared.id,
      theirs.id,
      null,
      null,
      shared.id,
    ]);
    expect(await species.findMany(anna, [])).toEqual([]);
  });

  it("NFR-12 findMany needs one transaction for any number of species", async () => {
    const made = [];
    for (let i = 0; i < 6; i++) made.push((await create(anna, values(name(`Aloe zaehl${i} `)))).id);
    let statements = 0;
    const counted = new Proxy(pool, {
      get(target, prop) {
        if (prop === "connect")
          return async () => {
            const c = await target.connect();
            return new Proxy(c, {
              get(client, p) {
                const v = Reflect.get(client, p, client) as unknown;
                if (p !== "query") return typeof v === "function" ? v.bind(client) : v;
                return (...a: unknown[]) => (
                  statements++,
                  (v as (...x: unknown[]) => unknown).apply(client, a)
                );
              },
            });
          };
        const v = Reflect.get(target, prop, target) as unknown;
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
    const few = await new SpeciesPostgres(counted).findMany(anna, made.slice(0, 2));
    const afterFew = statements;
    statements = 0;
    const many = await new SpeciesPostgres(counted).findMany(anna, made);
    expect(few.every((x) => x !== null) && many.every((x) => x !== null)).toBe(true);
    expect(statements).toBe(afterFew);
  });
});

describe("NFR-12 species search by Latin name", () => {
  it("NFR-12 the index species_latin_name serves the ordered search", async () => {
    const { rows } = await admin.query<{ indexdef: string }>(
      "select indexdef from pg_indexes where schemaname = 'public' and indexname = 'species_latin_name'",
    );
    expect(rows[0]?.indexdef).toContain("(latin_name)");
  });
});

describe("NFR-12 names of the own collection in one statement", () => {
  /** The pool with a count of the statements sent through it and its connections (NFR-12). */
  function countedPool(target: Pool): { pool: Pool; count: () => number } {
    let n = 0;
    const wrap = <T extends object>(obj: T): T =>
      new Proxy(obj, {
        get(o, prop) {
          const v = Reflect.get(o, prop, o) as unknown;
          if (prop === "query")
            return (...a: unknown[]) => (n++, (v as (...x: unknown[]) => unknown).apply(o, a));
          if (prop === "connect")
            return async () => wrap(await (v as () => Promise<object>).call(o));
          return typeof v === "function" ? v.bind(o) : v;
        },
      });
    return { pool: wrap(target), count: () => n };
  }

  it("NFR-12 latinNamesOf gives the names find gives for the given species; invisible ones are left out", async () => {
    const mine = await create(anna, values(name("Aloe kollektion-eigen ")));
    const shared = await create(anna, values(name("Aloe kollektion-frei ")));
    await approve(shared.id);
    const theirs = await create(ben, values(name("Aloe kollektion-fremd ")));
    const ids = [mine.id, shared.id, theirs.id, randomUUID()];
    const forAnna = await species.latinNamesOf(anna, ids);
    expect([...forAnna].sort()).toEqual([mine.latinName, shared.latinName].sort());
    expect([...(await species.latinNamesOf(ben, ids))].sort()).toEqual(
      [shared.latinName, theirs.latinName].sort(),
    );
    // The same names as the per-species `find` that this read replaces.
    const viaFind = (await Promise.all(ids.map((id) => species.find(anna, id)))).flatMap((s) =>
      s ? [s.latinName] : [],
    );
    expect([...forAnna].sort()).toEqual([...viaFind].sort());
    expect(await species.latinNamesOf(anna, [])).toEqual([]);
  });

  it("NFR-12 latinNamesOf needs one statement for any number of species", async () => {
    const made: string[] = [];
    for (let i = 0; i < 6; i++)
      made.push((await create(anna, values(name(`Aloe kollektion${i} `)))).id);
    const counted = countedPool(pool);
    const reader = new SpeciesPostgres(counted.pool);
    const before = counted.count();
    await reader.latinNamesOf(anna, made.slice(0, 2));
    const few = counted.count() - before;
    const middle = counted.count();
    await reader.latinNamesOf(anna, made);
    expect(counted.count() - middle).toBe(few);
  });
});

describe("FR-BES-24 visible cap of the species search (P-10)", () => {
  // A two-letter suffix per species keeps the Latin names unique and letters only.
  const suffix = (i: number) => String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26));
  /** `count` proposals of `user`, every Latin name of them contains `term`. */
  async function proposals(user: string, term: string, count: number): Promise<void> {
    for (let i = 0; i < count; i++) await create(user, values(`${term}${suffix(i)} sp`));
  }

  it("FR-BES-24 51 matching species give 50 hits and more=true", async () => {
    const term = name("Capmore");
    await proposals(anna, term, 51);
    const r = await species.search(anna, norm(term));
    expect(r.species).toHaveLength(50);
    expect(r.more).toBe(true);
  });

  it("FR-BES-24 exactly 50 matching species give 50 hits and more=false", async () => {
    const term = name("Capexact");
    await proposals(anna, term, 50);
    const r = await species.search(anna, norm(term));
    expect(r.species).toHaveLength(50);
    expect(r.more).toBe(false);
  });

  it("FR-BES-24 fewer matching species give all of them and more=false", async () => {
    const term = name("Capfew");
    await proposals(anna, term, 3);
    const r = await species.search(anna, norm(term));
    expect(r.species).toHaveLength(3);
    expect(r.more).toBe(false);
  });

  it("FR-BES-24 a foreign proposal does not count toward more: the owner sees no notice (P-05)", async () => {
    const term = name("Capforeign");
    await proposals(anna, term, 50);
    await proposals(ben, term, 5);
    const forAnna = await species.search(anna, norm(term));
    expect(forAnna.species).toHaveLength(50);
    expect(forAnna.more).toBe(false);
    const forBen = await species.search(ben, norm(term));
    expect(forBen.species).toHaveLength(5);
    expect(forBen.more).toBe(false);
  });

  it("FR-BES-24 the list without a term keeps the cap: at most 50 hits, and more only when more are visible", async () => {
    const all = await species.search(anna, null);
    expect(all.species.length).toBeLessThanOrEqual(50);
    if (all.more) expect(all.species).toHaveLength(50);
    if (all.species.length < 50) expect(all.more).toBe(false);
  });
});

describe("FR-BES-24 exact name beyond the cap of the search", () => {
  // Fifty proposals of anna contain the term and sort before the target in name order: the capped search cannot show it.
  const letters = (i: number) => String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26));

  it("FR-BES-24 exact finds a visible species by its Latin name beyond the cap, where search stops at 50", async () => {
    const term = name("Zzcap");
    const target = await create(anna, values(term));
    for (let i = 0; i < 50; i++) await create(anna, values(`Ca${letters(i)} ${term}`));
    const shown = await species.search(anna, norm(term));
    expect(shown.more).toBe(true);
    expect(shown.species.map((s) => s.id)).not.toContain(target.id);
    const exact = await species.exact(anna, norm(term));
    expect(exact.map((s) => s.id)).toEqual([target.id]);
    expect(exact[0]?.hit).toEqual({ field: "latin", display: term });
  });

  it("FR-BES-24 exact finds a visible species by its synonym and names the synonym as the hit", async () => {
    const synonym = name("Zzsyn");
    const a = await create(anna, values(name("Aloe synonym "), { synonyms: [synonym] }));
    const hits = await species.exact(anna, norm(synonym));
    expect(hits).toEqual([
      expect.objectContaining({ id: a.id, hit: { field: "synonym", display: synonym } }),
    ]);
  });

  it("FR-BES-24 exact is tenant-safe: another account's proposal is not returned (P-04)", async () => {
    const term = name("Zzfremd");
    const mine = await create(anna, values(term));
    const theirs = await create(ben, values(term));
    expect((await species.exact(anna, norm(term))).map((s) => s.id)).toEqual([mine.id]);
    expect((await species.exact(ben, norm(term))).map((s) => s.id)).toEqual([theirs.id]);
    expect(await species.exact(operator, norm(term))).toEqual([]);
  });

  it("FR-BES-24 exact of a term without a whole name match is empty; LIKE characters stay text", async () => {
    const term = name("Zzteil");
    await create(anna, values(term));
    expect(await species.exact(anna, norm(term).slice(0, 4))).toEqual([]);
    expect(await species.exact(anna, "%")).toEqual([]);
  });
});
