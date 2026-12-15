import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openOwnerPool, withAccount } from "../kernel/index.ts";
import { assignRole, createFixtureSpecimenOf, deleteAccountsWithCatalog } from "../fixtures.ts";
import { countRowsOfSpecies, createFixtureCareProfileOf } from "../review-fixtures.ts";
import { ReviewPostgres, SpeciesPostgres } from "./index.ts";
import type { SpeciesValues } from "./species/species.ts";

// US-BES-10, owner decision Q-165 (issue 2082) and the scoped count (owner decision 2026-12-15, migrations 0011 and 0012): taking an
// approval back, against a real PostgreSQL, with the owner of the suite that bypasses no row security (#294, the
// production shape). The count reads the other keepers' rows of the one species through the owner's policies
// `take_back_count`. The superuser-owner suite (take-back-superuser-owner.test.ts) keeps its own success path.
let pool: Pool;
let store: ReviewPostgres;
const [keeper, operator, reviewer, foreignKeeper] = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
const all = [keeper, operator, reviewer, foreignKeeper];
const run = randomUUID().slice(0, 8);

const values = (latinName: string): SpeciesValues => ({
  latinName,
  genus: latinName.split(" ")[0] ?? latinName,
  epithet: null,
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
});

/** A keeper's proposal under the Latin name `latin`; returns the species id and its review case id. */
async function proposal(latin: string) {
  const r = await new SpeciesPostgres(pool).create(keeper, values(latin), [
    { field: "latin", display: latin, norm: latin },
  ]);
  if (r.kind !== "fresh") throw new Error(`duplicate: ${latin}`);
  const cases = await withAccount(pool, operator, (c) =>
    c.query<{ id: string }>("select id from review_case where object_id = $1", [r.value.id]),
  );
  return { speciesId: r.value.id, caseId: cases.rows[0]?.id ?? "" };
}

/** A proposal the operator approves (`reviewed`); the take-back needs an approval. */
async function approved(latin: string) {
  const p = await proposal(latin);
  await store.decide(operator, p.caseId, "reviewed", null);
  return p;
}

/** The decision-log rows of one case that `account` can read. */
const logRowsSeenBy = (account: string, caseId: string) =>
  withAccount(pool, account, (c) =>
    c.query<{ n: number }>("select count(*)::int as n from review_decision where case_id = $1", [
      caseId,
    ]),
  ).then((r) => r.rows[0]?.n ?? 0);

beforeAll(async () => {
  pool = openOwnerPool();
  await migrate(pool);
  store = new ReviewPostgres(pool);
  for (const id of all)
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  await assignRole(pool, operator, "operator");
  await assignRole(pool, reviewer, "reviewer");
});

afterAll(async () => {
  await deleteAccountsWithCatalog(all);
  await pool.end();
});

describe("US-BES-10 take back an approval, against the database, plain owner (Q-165)", () => {
  it("a keeper or a reviewer cannot take an approval back: the database refuses, nothing changes", async () => {
    const p = await approved(`Take ${run} refused`);
    await expect(store.takeBack(keeper, p.caseId, "x")).rejects.toThrow(/Only the operator/);
    await expect(store.takeBack(reviewer, p.caseId, "x")).rejects.toThrow(/Only the operator/);
    expect((await store.find(keeper, p.caseId))?.status).toBe("reviewed");
    expect(await logRowsSeenBy(reviewer, p.caseId)).toBe(0);
  });

  it("US-BES-10 · Q-165 (owner decision 2026-12-15) the plain owner counts the other keepers' references: a foreign specimen and a foreign care profile refuse with their counts, nothing changes", async () => {
    const p = await approved(`Take ${run} counted`);
    await createFixtureSpecimenOf(pool, foreignKeeper, p.speciesId, `Fremd ${run}`);
    await createFixtureCareProfileOf(pool, foreignKeeper, p.speciesId);
    expect(await store.takeBack(operator, p.caseId, "Quelle fehlt")).toEqual({
      inUse: { specimens: 1, careProfiles: 1 },
    });
    expect((await store.find(keeper, p.caseId))?.status).toBe("reviewed");
    expect(await logRowsSeenBy(reviewer, p.caseId)).toBe(0);
  });

  it("US-BES-10 · Q-165 the plain owner takes an approval back when no other keeper uses the species, and the decision is logged", async () => {
    const p = await approved(`Take ${run} free`);
    const r = await store.takeBack(operator, p.caseId, "Lichtbedarf nicht geprüft");
    expect(r).toMatchObject({
      id: p.caseId,
      status: "proposal",
      reason: "Lichtbedarf nicht geprüft",
    });
    expect(await logRowsSeenBy(keeper, p.caseId)).toBe(1);
  });

  it("only an approval is taken back: an open proposal is refused by the database as well", async () => {
    const p = await proposal(`Take ${run} open`);
    await expect(store.takeBack(operator, p.caseId, "x")).rejects.toThrow(/not an approval/);
  });

  it("an unknown case gives no row", async () => {
    expect(await store.takeBack(operator, randomUUID(), "x")).toBeNull();
  });

  it("the application role cannot write the log directly", async () => {
    await expect(
      withAccount(pool, operator, (c) =>
        c.query(
          "insert into review_decision (account_id, case_id, decision, reason) values ($1, $2, 'approval_taken_back', 'x')",
          [keeper, randomUUID()],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

/** The take-back as the operator does it, then the setting as the application role sees it after the function. */
const takeBackAndReadSetting = (caseId: string) =>
  withAccount(pool, operator, async (c) => {
    const r = await c.query<{ takenBack: boolean }>(
      `select taken_back as "takenBack" from take_back_approval($1, $2)`,
      [caseId, "Quelle fehlt"],
    );
    const s = await c.query<{ value: string | null }>(
      "select nullif(current_setting('app.take_back_species', true), '') as value",
    );
    return { takenBack: r.rows[0]?.takenBack, setting: s.rows[0]?.value ?? null };
  });

describe("US-BES-10 · P-04 the scoped take-back count (owner decision 2026-12-15, migrations 0011 and 0012)", () => {
  it("US-BES-10 · P-04 the application role sets the setting itself and still reads no foreign specimen or care profile of that species", async () => {
    const p = await approved(`Take ${run} app role`);
    await createFixtureSpecimenOf(pool, foreignKeeper, p.speciesId, `Fremd ${run} app`);
    await createFixtureCareProfileOf(pool, foreignKeeper, p.speciesId);
    const seen = await withAccount(pool, operator, async (c) => {
      await c.query("select set_config('app.take_back_species', $1, true)", [p.speciesId]);
      return countRowsOfSpecies(c, p.speciesId);
    });
    expect(seen).toEqual({ specimens: 0, profiles: 0 });
  });

  it("US-BES-10 · P-04 the owner reads only the named species while the setting names it, and nothing once it is cleared", async () => {
    const named = await approved(`Take ${run} named`);
    const other = await approved(`Take ${run} other`);
    await createFixtureSpecimenOf(pool, foreignKeeper, named.speciesId, `Fremd ${run} named`);
    await createFixtureSpecimenOf(pool, foreignKeeper, other.speciesId, `Fremd ${run} other`);
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('app.take_back_species', $1, true)", [named.speciesId]);
      const count = async (speciesId: string) =>
        (await countRowsOfSpecies(client, speciesId)).specimens;
      const namedRows = await count(named.speciesId);
      const otherRows = await count(other.speciesId);
      await client.query("select set_config('app.take_back_species', '', true)");
      const clearedRows = await count(named.speciesId);
      await client.query("rollback");
      expect({ namedRows, otherRows, clearedRows }).toEqual({
        namedRows: 1,
        otherRows: 0,
        clearedRows: 0,
      });
    } finally {
      client.release();
    }
  });

  it("US-BES-10 · P-04 the owner reads only the care profiles of the named species while the setting names it, and none once it is cleared", async () => {
    const named = await approved(`Take ${run} profile named`);
    const other = await approved(`Take ${run} profile other`);
    await createFixtureCareProfileOf(pool, foreignKeeper, named.speciesId);
    await createFixtureCareProfileOf(pool, foreignKeeper, other.speciesId);
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('app.take_back_species', $1, true)", [named.speciesId]);
      const count = async (speciesId: string) =>
        (await countRowsOfSpecies(client, speciesId)).profiles;
      const namedRows = await count(named.speciesId);
      const otherRows = await count(other.speciesId);
      await client.query("select set_config('app.take_back_species', '', true)");
      const clearedRows = await count(named.speciesId);
      await client.query("rollback");
      expect({ namedRows, otherRows, clearedRows }).toEqual({
        namedRows: 1,
        otherRows: 0,
        clearedRows: 0,
      });
    } finally {
      client.release();
    }
  });

  it("US-BES-10 · P-04 the take-back clears the setting when another keeper uses the species: refused, nothing changes", async () => {
    const p = await approved(`Take ${run} refused scope`);
    await createFixtureSpecimenOf(pool, foreignKeeper, p.speciesId, `Fremd ${run} refused`);
    expect(await takeBackAndReadSetting(p.caseId)).toEqual({ takenBack: false, setting: null });
    expect((await store.find(keeper, p.caseId))?.status).toBe("reviewed");
  });

  it("US-BES-10 · P-04 the take-back clears the setting when it succeeds, and the approval becomes a proposal", async () => {
    const p = await approved(`Take ${run} free scope`);
    expect(await takeBackAndReadSetting(p.caseId)).toEqual({ takenBack: true, setting: null });
    expect((await store.find(keeper, p.caseId))?.status).toBe("proposal");
  });
});
