import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assignRole, createAccountWithName, deleteAccountsWithCatalog } from "../../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool } from "../../kernel/index.ts";
import { CorrectionPostgres } from "../../catalog/index.ts";
import {
  approvedSpeciesOf,
  createSpecies,
  decideCase,
  idOf,
} from "../../catalog/corrections/decision-fixtures.ts";
import {
  accountCount,
  correctionDecisions,
  provenanceOf,
  reviewCasesOf,
} from "../../erasure-catalog-fixtures.ts";
import { AccountDeletionPostgres } from "./deletion.ts";

// US-ACC-04 (decided 2026-12-27; issue 3344): a reviewer who is deleted leaves the decisions of the other keepers as
// they are. The corrections the reviewer accepted or rejected keep status, reason and value and lose only decided_by;
// the review cases it decided keep status and reason. The erasure runs through erase_account(), as in the running app.
let owner: Pool;
let admin: Pool;
let deletions: AccountDeletionPostgres;
let corrections: CorrectionPostgres;
const run = randomUUID().slice(0, 8);
const NOW = new Date();
const reviewer = randomUUID(); // the reviewer who is erased
const living = randomUUID(); // a keeper who stays; its corrections and species are decided by the reviewer
const operator = randomUUID(); // approves the species of the keeper, as in the running app
const REASON = {
  accepted: `reviewer accepted reason ${run}`,
  rejected: `reviewer rejected reason ${run}`,
};
const VALUE = { accepted: `Accepted by reviewer ${run}`, rejected: `Rejected by reviewer ${run}` };
const REJECT_REASON = `Not enough evidence ${run}`;
const CASE_REJECT_REASON = `Duplicate of another name ${run}`;

let species: string; // approved by the operator; the reviewer decides its corrections
let approvedCase: string; // approved by the reviewer
let refusedCase: string; // rejected by the reviewer
let ids: { accepted: string; rejected: string };

const makeDue = (account: string) =>
  admin.query(
    `update account_deletion set requested_at = now() - interval '8 days', due_at = now() - interval '1 day'
      where account_id = $1`,
    [account],
  );

beforeAll(async () => {
  owner = openOwnerPool();
  admin = openFixturePool();
  deletions = new AccountDeletionPostgres(owner);
  corrections = new CorrectionPostgres(owner);
  await migrate(owner);
  await createAccountWithName(owner, reviewer, `Reviewer ${run}`);
  await createAccountWithName(owner, living, `Living ${run}`);
  await createAccountWithName(owner, operator, `Operator ${run}`);
  await assignRole(owner, reviewer, "reviewer");
  await assignRole(owner, operator, "operator");
  species = await approvedSpeciesOf(owner, living, operator, `Reviewer erase a${run}`);
  approvedCase = await createSpecies(owner, living, `Reviewer erase b${run}`);
  await decideCase(owner, {
    decider: reviewer,
    viewer: operator,
    speciesId: approvedCase,
    status: "reviewed",
    reason: null,
  });
  refusedCase = await createSpecies(owner, living, `Reviewer erase c${run}`);
  await decideCase(owner, {
    decider: reviewer,
    viewer: operator,
    speciesId: refusedCase,
    status: "rejected",
    reason: CASE_REJECT_REASON,
  });

  const accepted = idOf(
    await corrections.create(living, {
      speciesId: species,
      field: "germanName",
      proposedValue: VALUE.accepted,
      reason: REASON.accepted,
      source: null,
    }),
  );
  await corrections.accept(reviewer, accepted);
  const rejected = idOf(
    await corrections.create(living, {
      speciesId: species,
      field: "botanicalStory",
      proposedValue: VALUE.rejected,
      reason: REASON.rejected,
      source: null,
    }),
  );
  await corrections.reject(reviewer, rejected, REJECT_REASON);
  ids = { accepted, rejected };

  await deletions.request(reviewer, new Date(NOW.getTime() + 7 * 86_400_000));
  await makeDue(reviewer);
});

afterAll(async () => {
  await deleteAccountsWithCatalog([reviewer, living, operator]);
  await Promise.all([owner.end(), admin.end()]);
});

describe("US-ACC-04 the decisions of an erased reviewer keep their content and lose only the reviewer", () => {
  it("US-ACC-04 the erasure of a reviewer completes; the corrections it decided do not block it", async () => {
    await expect(deletions.erase(reviewer, NOW)).resolves.toEqual({ subject: null });
  });

  it("US-ACC-04 the reviewer's account is gone", async () => {
    expect(await accountCount(admin, reviewer)).toBe(0);
  });

  it("US-ACC-04 the corrections the reviewer accepted or rejected keep status, reason and value; decided_by is null", async () => {
    const rows = await correctionDecisions(admin, [ids.accepted, ids.rejected]);
    expect(rows.find((r) => r.id === ids.accepted)).toMatchObject({
      status: "accepted",
      proposed_value: VALUE.accepted,
      reason: REASON.accepted,
      decision_reason: null,
      decided_by: null,
    });
    expect(rows.find((r) => r.id === ids.rejected)).toMatchObject({
      status: "rejected",
      proposed_value: VALUE.rejected,
      reason: REASON.rejected,
      decision_reason: REJECT_REASON,
      decided_by: null,
    });
  });

  it("US-ACC-04 the value the reviewer accepted stays in the provenance; its set_by is null", async () => {
    const rows = await provenanceOf(admin, species, "german_name");
    expect(rows.find((p) => p.value === VALUE.accepted)).toMatchObject({ set_by: null });
  });

  it("US-ACC-04 the review cases the reviewer decided keep status and reason; reviewer_id is null", async () => {
    const rows = await reviewCasesOf(admin, [approvedCase, refusedCase]);
    expect(rows.find((r) => r.object_id === approvedCase)).toMatchObject({
      status: "reviewed",
      reviewer_id: null,
    });
    expect(rows.find((r) => r.object_id === refusedCase)).toMatchObject({
      status: "rejected",
      reason: CASE_REJECT_REASON,
      reviewer_id: null,
    });
  });
});
