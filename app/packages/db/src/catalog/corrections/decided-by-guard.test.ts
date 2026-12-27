import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assignRole, createAccountWithName, deleteAccountsWithCatalog } from "../../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../../kernel/index.ts";
import { correctionDecisions } from "../../erasure-catalog-fixtures.ts";
import { CorrectionPostgres } from "../index.ts";
import { approvedSpeciesOf, idOf } from "./decision-fixtures.ts";

// US-ACC-04 (decided 2026-12-27; issue 3344): a decision is written by the reviewer's accept or reject, never by a plain
// update. The erasure of a reviewer clears decided_by through a foreign key, and only that path may do so. A keeper and a
// reviewer who clear decided_by by hand are refused, with or without another column changed (42501). The app role sees
// another keeper's correction only through the row rule of the owner (a reviewer's policy applies to the owner role
// alone), so a reviewer's plain update of another keeper's correction changes no row at all.
let owner: Pool;
let admin: Pool;
let corrections: CorrectionPostgres;
const run = randomUUID().slice(0, 8);
const creator = randomUUID();
const kept = randomUUID(); // a keeper whose correction a reviewer accepted
const reviewer = randomUUID(); // a reviewer who proposes a correction of its own; a second reviewer accepts it
const second = randomUUID();
const operator = randomUUID();
let keptCorrection: string;
let ownCorrection: string;

beforeAll(async () => {
  owner = openOwnerPool();
  admin = openFixturePool();
  corrections = new CorrectionPostgres(owner);
  await migrate(owner);
  await createAccountWithName(owner, creator, `Creator ${run}`);
  await createAccountWithName(owner, kept, `Kept ${run}`);
  await createAccountWithName(owner, reviewer, `Reviewer ${run}`);
  await createAccountWithName(owner, second, `Second reviewer ${run}`);
  await createAccountWithName(owner, operator, `Operator ${run}`);
  await assignRole(owner, reviewer, "reviewer");
  await assignRole(owner, second, "reviewer");
  await assignRole(owner, operator, "operator");
  const species = await approvedSpeciesOf(owner, creator, operator, `Decided guard ${run}`);
  keptCorrection = idOf(
    await corrections.create(kept, {
      speciesId: species,
      field: "botanicalStory",
      proposedValue: `Guarded story ${run}`,
      reason: `Guarded reason ${run}`,
      source: null,
    }),
  );
  await corrections.accept(second, keptCorrection);
  ownCorrection = idOf(
    await corrections.create(reviewer, {
      speciesId: species,
      field: "botanicalStory",
      proposedValue: `Reviewer story ${run}`,
      reason: `Reviewer reason ${run}`,
      source: null,
    }),
  );
  await corrections.accept(second, ownCorrection);
});

afterAll(async () => {
  await deleteAccountsWithCatalog([creator, kept, reviewer, second, operator]);
  await Promise.all([owner.end(), admin.end()]);
});

/** A plain statement on a correction through the account's own connection, as the running app would send it. */
const plainUpdate = (account: string, sql: string, params: unknown[]) =>
  withAccount(owner, account, (c) => c.query(sql, params));

const CLEAR = "update catalog_correction set decided_by = null where id = $1";
const CLEAR_WITH_OTHER =
  "update catalog_correction set decided_by = null, decision_reason = $2 where id = $1";

describe("US-ACC-04 a decided correction keeps its reviewer against plain updates", () => {
  it("US-ACC-04 the keeper who owns a decided correction cannot clear decided_by", async () => {
    await expect(plainUpdate(kept, CLEAR, [keptCorrection])).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("US-ACC-04 the keeper cannot clear decided_by together with another column", async () => {
    await expect(
      plainUpdate(kept, CLEAR_WITH_OTHER, [keptCorrection, "changed by hand"]),
    ).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("US-ACC-04 a reviewer cannot clear decided_by of its own correction, decided by another reviewer", async () => {
    await expect(plainUpdate(reviewer, CLEAR, [ownCorrection])).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("US-ACC-04 a reviewer cannot clear decided_by of its own correction together with another column", async () => {
    await expect(
      plainUpdate(reviewer, CLEAR_WITH_OTHER, [ownCorrection, "changed by hand"]),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("US-ACC-04 a reviewer's plain update of another keeper's correction changes no row", async () => {
    await expect(
      plainUpdate(second, CLEAR, [keptCorrection]).then((r) => r.rowCount),
    ).resolves.toBe(0);
  });

  it("US-ACC-04 decided_by and the decisions stay as the reviewers made them after the refused updates", async () => {
    const rows = await correctionDecisions(admin, [keptCorrection, ownCorrection]);
    expect(rows.find((r) => r.id === keptCorrection)).toMatchObject({
      status: "accepted",
      decision_reason: null,
      decided_by: second,
    });
    expect(rows.find((r) => r.id === ownCorrection)).toMatchObject({
      status: "accepted",
      decision_reason: null,
      decided_by: second,
    });
  });
});
