import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../kernel/index.ts";
import { assignRole, deleteAccountsWithCatalog } from "../fixtures.ts";
import { removeFixtureAccounts } from "../review-fixtures.ts";
import { ReviewPostgres, SpeciesPostgres } from "./index.ts";
import type { SpeciesValues } from "./species/species.ts";

// US-BES-10, US-ACC-04 (issue 2914): the proposer of a review case never learns who decided. The decider is written to
// `review_case.reviewer_id`, which the application role cannot read (migration 0034); `reviewed_by` stays granted to the
// application role for the previous app version, but it is NULL from now on. The rows are read as the owner and as
// the application role, where the owner observes the decider through the fixture pool (superuser, sees every row).
let pool: Pool;
let admin: Pool;
let review: ReviewPostgres;
let species: SpeciesPostgres;
const [keeper, reviewer, foreign] = [randomUUID(), randomUUID(), randomUUID()];
const all = [keeper, reviewer, foreign];
const run = randomUUID().slice(0, 8);

// The columns of the previous app version (review-columns.ts before migration 0034): they still run as the application role.
const PREVIOUS_COLUMNS = `id, account_id as "creatorId", object_kind as "objectKind", object_id as "objectId",
  status, reason, reviewed_by as "reviewedBy",
  to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "createdAt", merged_into as "mergedInto"`;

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
const names = (latin: string) => [{ field: "latin" as const, display: latin, norm: latin }];

/** A keeper's proposal under the Latin name `latin`; returns the species id and the review case id. */
async function proposal(latin: string) {
  const r = await species.create(keeper, values(latin), names(latin));
  if (r.kind !== "fresh") throw new Error(`duplicate: ${latin}`);
  const cases = await withAccount(pool, reviewer, (c) =>
    c.query<{ id: string }>("select id from review_case where object_id = $1", [r.value.id]),
  );
  return { speciesId: r.value.id, caseId: cases.rows[0]?.id ?? "" };
}

/** The decider and the reviewed_by column of a case, read as the fixture superuser (which sees every row). */
async function observed(caseId: string) {
  const r = await admin.query<{ reviewer_id: string | null; reviewed_by: string | null }>(
    "select reviewer_id, reviewed_by from review_case where id = $1",
    [caseId],
  );
  return r.rows[0];
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  review = new ReviewPostgres(pool);
  species = new SpeciesPostgres(pool);
  for (const id of all) await admin.query("insert into account (id) values ($1)", [id]);
  await assignRole(pool, reviewer, "reviewer");
});

afterAll(async () => {
  await deleteAccountsWithCatalog(all);
  await admin.end();
  await pool.end();
});

describe("US-BES-10 US-ACC-04 the proposer of a case never learns who decided", () => {
  it("US-ACC-04 US-BES-10 the creator cannot select the decider of its rejected case: by name, by every column and by the whole row", async () => {
    const p = await proposal(`Hidden ${run} named`);
    await review.decide(reviewer, p.caseId, "rejected", "Quelle fehlt");
    for (const sql of [
      "select reviewer_id from review_case",
      "select * from review_case",
      "select to_jsonb(c) from review_case c",
    ]) {
      await expect(withAccount(pool, keeper, (c) => c.query(sql))).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it("US-ACC-04 US-BES-10 the creator reads its rejected case with reviewed_by null, and the store's answer names no reviewer", async () => {
    const p = await proposal(`Hidden ${run} rejected`);
    await review.decide(reviewer, p.caseId, "rejected", "Quelle fehlt");
    const own = await withAccount(pool, keeper, (c) =>
      c.query<{ reviewed_by: string | null }>("select reviewed_by from review_case where id = $1", [
        p.caseId,
      ]),
    );
    expect(own.rows).toEqual([{ reviewed_by: null }]);
    const found = await review.find(keeper, p.caseId);
    expect(found?.status).toBe("rejected");
    expect(JSON.stringify(found)).not.toContain(reviewer);
    expect(await observed(p.caseId)).toEqual({ reviewer_id: reviewer, reviewed_by: null });
  });

  it("US-ACC-04 US-BES-10 the reviewer's rejection, approval and merge write reviewer_id and leave reviewed_by null", async () => {
    const rejectedCase = await proposal(`Hidden ${run} decided`);
    await review.decide(reviewer, rejectedCase.caseId, "rejected", "Doppelt");
    expect(await observed(rejectedCase.caseId)).toEqual({
      reviewer_id: reviewer,
      reviewed_by: null,
    });

    const approved = await proposal(`Hidden ${run} approved`);
    await review.approve(reviewer, approved.caseId, `hidden ${run} approved`);
    expect(await observed(approved.caseId)).toEqual({ reviewer_id: reviewer, reviewed_by: null });

    const target = await proposal(`Hidden ${run} target`);
    await review.decide(reviewer, target.caseId, "reviewed", null);
    const merged = await proposal(`Hidden ${run} merged`);
    const outcome = await review.merge(reviewer, merged.caseId, target.speciesId);
    expect(outcome).not.toBeNull();
    expect(await observed(merged.caseId)).toEqual({ reviewer_id: reviewer, reviewed_by: null });
  });

  it("US-BES-10 a curated case created by a reviewer records the reviewer in reviewer_id, not in reviewed_by", async () => {
    const created = await review.create(reviewer, {
      objectKind: "species",
      objectId: randomUUID(),
      status: "curated",
    });
    expect(created).not.toBe("present");
    if (created === "present") return;
    expect(await observed(created.id)).toEqual({ reviewer_id: reviewer, reviewed_by: null });
  });

  it("US-BES-10 the repropose of a rejected proposal clears the decider: reviewer_id is null again and the creator reads no reviewer", async () => {
    const p = await proposal(`Hidden ${run} again`);
    await review.decide(reviewer, p.caseId, "rejected", "Quelle fehlt");
    expect(await observed(p.caseId)).toEqual({ reviewer_id: reviewer, reviewed_by: null });
    const r = await species.repropose(
      keeper,
      p.speciesId,
      values(`Hidden ${run} again 2`),
      names(`Hidden ${run} again 2`),
    );
    expect(r).toMatchObject({ kind: "fresh" });
    expect(await observed(p.caseId)).toEqual({ reviewer_id: null, reviewed_by: null });
  });

  it("US-ACC-04 US-BES-10 the previous app version's columns still run as the application role: reviewed_by reads null, its decision is written to reviewer_id", async () => {
    const p = await proposal(`Hidden ${run} previous`);
    const decided = await withAccount(pool, reviewer, (c) =>
      c.query(
        `update review_case set status = 'rejected', reason = 'Quelle fehlt' where id = $1 returning ${PREVIOUS_COLUMNS}`,
        [p.caseId],
      ),
    );
    expect(decided.rows).toMatchObject([{ status: "rejected", reviewedBy: null }]);
    const read = await withAccount(pool, keeper, (c) =>
      c.query(`select ${PREVIOUS_COLUMNS} from review_case where id = $1`, [p.caseId]),
    );
    expect(read.rows).toMatchObject([{ status: "rejected", reviewedBy: null }]);
    expect(await observed(p.caseId)).toEqual({ reviewer_id: reviewer, reviewed_by: null });
  });

  it("US-ACC-04 US-BES-10 the application role cannot write the decider: a direct write of reviewer_id is refused, reviewed_by stays null", async () => {
    const p = await proposal(`Hidden ${run} forged`);
    await expect(
      withAccount(pool, reviewer, (c) =>
        c.query("update review_case set reviewer_id = $2 where id = $1", [p.caseId, foreign]),
      ),
    ).rejects.toThrow(/permission denied/);
    await withAccount(pool, reviewer, (c) =>
      c.query("update review_case set reviewed_by = $2 where id = $1", [p.caseId, foreign]),
    );
    expect(await observed(p.caseId)).toEqual({ reviewer_id: null, reviewed_by: null });
  });

  it("US-ACC-04 US-BES-10 erasing the reviewer keeps the case and its status; reviewer_id becomes null", async () => {
    const gone = randomUUID();
    await admin.query("insert into account (id) values ($1)", [gone]);
    await assignRole(pool, gone, "reviewer");
    const p = await proposal(`Hidden ${run} erased reviewer`);
    await review.decide(gone, p.caseId, "rejected", "Doppelt");
    await removeFixtureAccounts(admin, [gone]);
    expect(await observed(p.caseId)).toEqual({ reviewer_id: null, reviewed_by: null });
    const kept = await admin.query<{ status: string }>(
      "select status from review_case where id = $1",
      [p.caseId],
    );
    expect(kept.rows).toEqual([{ status: "rejected" }]);
  });

  it("US-ACC-04 US-BES-10 erasing the creator keeps the case without its account, and the reviewer stays in reviewer_id", async () => {
    const leaver = randomUUID();
    await admin.query("insert into account (id) values ($1)", [leaver]);
    const created = await review.create(leaver, {
      objectKind: "species",
      objectId: randomUUID(),
      status: "proposal",
    });
    if (created === "present") throw new Error("present");
    await review.decide(reviewer, created.id, "rejected", "Quelle fehlt");
    await removeFixtureAccounts(admin, [leaver]);
    const row = await admin.query<{ account_id: string | null; reviewer_id: string | null }>(
      "select account_id, reviewer_id from review_case where id = $1",
      [created.id],
    );
    expect(row.rows).toEqual([{ account_id: null, reviewer_id: reviewer }]);
  });
});
