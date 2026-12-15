import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../kernel/index.ts";
import { assignRole } from "../fixtures.ts";
import { createFixtureTakeBackLog, removeFixtureAccounts } from "../review-fixtures.ts";

// US-ACC-04 QG-D2 US-BES-10 (#907, owner decision Q-165, issue 2044 round 3): the decider of a take-back stays hidden. The
// column `decided_by` is not granted to the application role (migration 0010); the creator reads the decision through the
// columns that remain, and no account reads the decider through the application.
let pool: Pool;
let admin: Pool;
const [keeper, operator, reviewer] = [randomUUID(), randomUUID(), randomUUID()];
const caseId = randomUUID();
const accounts = [keeper, operator, reviewer];

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  for (const id of accounts) await admin.query("insert into account (id) values ($1)", [id]);
  await assignRole(pool, operator, "operator");
  await assignRole(pool, reviewer, "reviewer");
  await createFixtureTakeBackLog(admin, keeper, caseId, operator);
});

afterAll(async () => {
  await removeFixtureAccounts(admin, accounts);
  await admin.end();
  await pool.end();
});

describe("US-ACC-04 QG-D2 US-BES-10 the decider of a take-back stays hidden", () => {
  it("US-ACC-04 QG-D2 US-BES-10 the creator reads the decision without the decider's column", async () => {
    const r = await withAccount(pool, keeper, (c) =>
      c.query<{ decision: string; reason: string; case_id: string }>(
        "select id, decision, reason, decided_at, case_id from review_decision where case_id = $1",
        [caseId],
      ),
    );
    expect(r.rows).toMatchObject([
      { decision: "approval_taken_back", reason: "Quelle fehlt", case_id: caseId },
    ]);
  });

  it("US-ACC-04 QG-D2 US-BES-10 the creator cannot select the decider, by name or with every column", async () => {
    await expect(
      withAccount(pool, keeper, (c) => c.query("select decided_by from review_decision")),
    ).rejects.toThrow(/permission denied/);
    await expect(
      withAccount(pool, keeper, (c) => c.query("select * from review_decision")),
    ).rejects.toThrow(/permission denied/);
    await expect(
      withAccount(pool, keeper, (c) => c.query("select to_jsonb(d) from review_decision d")),
    ).rejects.toThrow(/permission denied/);
  });

  it("US-ACC-04 QG-D2 US-BES-10 neither the operator nor a reviewer reads the decider through the application", async () => {
    for (const account of [operator, reviewer]) {
      await expect(
        withAccount(pool, account, (c) => c.query("select decided_by from review_decision")),
      ).rejects.toThrow(/permission denied/);
    }
  });
});
