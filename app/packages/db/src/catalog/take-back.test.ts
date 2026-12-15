import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openOwnerPool, withAccount } from "../kernel/index.ts";
import { assignRole, deleteAccountsWithCatalog } from "../fixtures.ts";
import { ReviewPostgres, SpeciesPostgres } from "./index.ts";
import type { SpeciesValues } from "./species/species.ts";

// US-BES-10, owner decision Q-165 (issue 2082): taking an approval back, against a real PostgreSQL, in the suite whose
// owner does not bypass row security (#294). The refusals that come before the count run here. The count itself needs an
// owner that bypasses row security; its success path and the decision log run in take-back-superuser-owner.test.ts.
let pool: Pool;
let store: ReviewPostgres;
const [keeper, operator, reviewer] = [randomUUID(), randomUUID(), randomUUID()];
const all = [keeper, operator, reviewer];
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

  it("the count refuses to run with an owner that does not bypass row security: unavailable, nothing changes (P-10)", async () => {
    const p = await approved(`Take ${run} plain owner`);
    expect(await store.takeBack(operator, p.caseId, "Quelle fehlt")).toBe("unavailable");
    expect((await store.find(keeper, p.caseId))?.status).toBe("reviewed");
    expect(await logRowsSeenBy(reviewer, p.caseId)).toBe(0);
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
