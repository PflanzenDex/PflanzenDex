import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openFixturePool, openOwnerPool } from "../../kernel/index.ts";
import { createFixtureTakeBackLog, removeFixtureAccounts } from "../../review-fixtures.ts";
import { AccountDataPostgres } from "./data-export.ts";

// US-ACC-04 QG-D2 US-BES-10 (#907, security review M1): a take-back's decision-log row reaches the creator's data export
// without `decided_by`, which names the operator who decided (P-05). The row is written directly here as the fixture
// owner; the take-back function itself needs a superuser owner (catalog/take-back-superuser-owner.test.ts).
let pool: Pool;
let admin: Pool;
const keeper = randomUUID();
const operator = randomUUID();
const caseId = randomUUID();

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  for (const id of [keeper, operator]) {
    await admin.query("insert into account (id) values ($1)", [id]);
  }
  await createFixtureTakeBackLog(admin, keeper, caseId, operator);
});

afterAll(async () => {
  await removeFixtureAccounts(admin, [keeper, operator]);
  await admin.end();
  await pool.end();
});

describe("US-ACC-04 QG-D2 US-BES-10 the decision log in the data export", () => {
  it("US-ACC-04 QG-D2 US-BES-10 the creator's export carries the decision log row without the decider (P-05, #907)", async () => {
    const snapshot = await new AccountDataPostgres(pool).read(keeper);
    const mine = (snapshot?.tables["review_decision"] ?? []).find((z) => z["case_id"] === caseId);
    expect(mine).toMatchObject({
      account_id: keeper,
      decision: "approval_taken_back",
      reason: "Quelle fehlt",
    });
    expect(mine).not.toHaveProperty("decided_by");
  });
});
