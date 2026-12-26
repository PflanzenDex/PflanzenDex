import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withAccount } from "../kernel/index.ts";
import {
  assignRole,
  createAccountWithName,
  createFixtureSpecimenOf,
  createSuperuserOwnerDatabase,
  type SuperuserOwnerDatabase,
} from "../fixtures.ts";
import { ReviewPostgres, SpeciesPostgres } from "./index.ts";
import type { SpeciesValues } from "./species/species.ts";

// US-BES-10, owner decision Q-165 (issue 2082), #907: the take-back with a SUPERUSER as owner of the tables (a scratch
// database, see createSuperuserOwnerDatabase). The count of other keepers' references reads their rows, which only an
// owner that bypasses row security sees; the same answer as the plain owner would give with those rows visible. The
// decision log is read by its creator and by reviewers, and never by another keeper.
let db: SuperuserOwnerDatabase;
let pool: Pool;
let store: ReviewPostgres;
const [keeper, foreign, operator, reviewer] = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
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
  db = await createSuperuserOwnerDatabase("takeback");
  pool = db.pool;
  store = new ReviewPostgres(pool);
  await createAccountWithName(pool, keeper, `K-${keeper.slice(0, 4)}`);
  await createAccountWithName(pool, foreign, `F-${foreign.slice(0, 4)}`);
  await createAccountWithName(pool, operator, `O-${operator.slice(0, 4)}`);
  await createAccountWithName(pool, reviewer, `R-${reviewer.slice(0, 4)}`);
  await assignRole(pool, operator, "operator");
  await assignRole(pool, reviewer, "reviewer");
});

afterAll(async () => {
  await db.drop();
});

describe("US-BES-10 take back an approval, superuser owner (Q-165, #907)", () => {
  it("the operator takes an approved species back: a proposal with the reason, and the decision is logged", async () => {
    const p = await approved(`Take ${run} one`);
    const r = await store.takeBack(operator, p.caseId, "Lichtbedarf nicht geprüft");
    expect(r).toMatchObject({
      id: p.caseId,
      status: "proposal",
      reason: "Lichtbedarf nicht geprüft",
    });
    const log = await withAccount(pool, operator, (c) =>
      c.query<{ decision: string; reason: string; accountId: string }>(
        `select decision, reason, account_id as "accountId" from review_decision where case_id = $1`,
        [p.caseId],
      ),
    );
    expect(log.rows).toEqual([
      { decision: "approval_taken_back", reason: "Lichtbedarf nicht geprüft", accountId: keeper },
    ]);
    // The decider is recorded, but no application role reads it (US-ACC-04 QG-D2, migration 0010): the superuser reads it.
    const decider = await pool.query<{ decidedBy: string }>(
      `select decided_by as "decidedBy" from review_decision where case_id = $1`,
      [p.caseId],
    );
    expect(decider.rows).toEqual([{ decidedBy: operator }]);
  });

  it("the creator reads the proposal and its reason after the take-back", async () => {
    const p = await approved(`Take ${run} creator`);
    await store.takeBack(operator, p.caseId, "Quelle fehlt");
    expect(await store.find(keeper, p.caseId)).toMatchObject({
      status: "proposal",
      reason: "Quelle fehlt",
    });
  });

  it("US-ACC-04 US-BES-10 the creator of a taken-back approval reads no operator: reviewer_id is refused, reviewed_by is null, the owner sees the operator", async () => {
    const p = await approved(`Take ${run} hidden`);
    await store.takeBack(operator, p.caseId, "Quelle fehlt");
    await expect(
      withAccount(pool, keeper, (c) =>
        c.query("select reviewer_id from review_case where id = $1", [p.caseId]),
      ),
    ).rejects.toThrow(/permission denied/);
    const own = await withAccount(pool, keeper, (c) =>
      c.query<{ reviewed_by: string | null }>("select reviewed_by from review_case where id = $1", [
        p.caseId,
      ]),
    );
    expect(own.rows).toEqual([{ reviewed_by: null }]);
    const who = await pool.query<{ reviewer_id: string | null }>(
      "select reviewer_id from review_case where id = $1",
      [p.caseId],
    );
    expect(who.rows).toEqual([{ reviewer_id: operator }]);
  });

  it("the creator's own specimen does not block the take-back", async () => {
    const p = await approved(`Take ${run} own`);
    await createFixtureSpecimenOf(pool, keeper, p.speciesId, "Eigene");
    const r = await store.takeBack(operator, p.caseId, "Quelle fehlt");
    expect(r).not.toBe("unavailable");
    expect(r && typeof r === "object" && "inUse" in r).toBe(false);
  });

  it("another keeper's specimen refers to the species: refused with the counts, nothing changes", async () => {
    const p = await approved(`Take ${run} used`);
    await createFixtureSpecimenOf(pool, foreign, p.speciesId, "Fremde Pflanze");
    const r = await store.takeBack(operator, p.caseId, "Quelle fehlt");
    expect(r).toEqual({ inUse: { specimens: 1, careProfiles: 0 } });
    expect((await store.find(keeper, p.caseId))?.status).toBe("reviewed");
    expect(await logRowsSeenBy(operator, p.caseId)).toBe(0);
  });

  it("the decision log is private: the creator and the reviewers read it, another keeper reads nothing", async () => {
    const p = await approved(`Take ${run} log`);
    await store.takeBack(operator, p.caseId, "Quelle fehlt");
    expect(await logRowsSeenBy(keeper, p.caseId)).toBe(1);
    expect(await logRowsSeenBy(reviewer, p.caseId)).toBe(1);
    expect(await logRowsSeenBy(foreign, p.caseId)).toBe(0);
  });

  it("US-BES-10 a case whose creator is gone is refused with creator_missing, nothing changes (M3, #907)", async () => {
    const p = await approved(`Take ${run} gone`);
    // The state after the creator's account is erased: the foreign key sets the case's account to null (ON DELETE SET NULL).
    await pool.query("update review_case set account_id = null where id = $1", [p.caseId]);
    expect(await store.takeBack(operator, p.caseId, "Quelle fehlt")).toBe("creator_missing");
    const status = await pool.query<{ status: string }>(
      "select status from review_case where id = $1",
      [p.caseId],
    );
    expect(status.rows[0]?.status).toBe("reviewed");
    const log = await pool.query<{ n: number }>(
      "select count(*)::int as n from review_decision where case_id = $1",
      [p.caseId],
    );
    expect(log.rows[0]?.n).toBe(0);
  });
});
