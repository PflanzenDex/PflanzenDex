import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  accountCount,
  caseRow,
  caseStatus,
  mergeTargetPorts,
  specimenCount,
  speciesCount,
} from "../../erasure-merge-target-fixtures.ts";
import type { MergeTargetPorts } from "../../erasure-merge-target-fixtures.ts";
import {
  approvedSpecies,
  eraseDueAccount,
  proposeSpecies,
} from "../../erasure-merge-target-setup.ts";
import type { Proposal } from "../../erasure-merge-target-setup.ts";
import { assignRole, createAccountWithName } from "../../fixtures.ts";
import { createFileDatabase, migrate, openPool } from "../../kernel/index.ts";

// US-ACC-04 (assumption, issue 3369): a keeper whose own species proposal was merged into another approved species cannot
// erase the account. The merged species is hidden from the owner by the row rule `visible` (a merged species is not
// visible), so the DELETE of `erase_catalog_contributions()` skips it, and the review case delete that follows is refused
// by `species_object_kind_id_fkey`. A merge alone is enough, no take-back. Real PostgreSQL, a database of its own owned by
// the test owner role (not superuser, not BYPASSRLS, so row-level security applies as in production), erasure through
// `erase_account()` as the job runs it.
let created: Awaited<ReturnType<typeof createFileDatabase>>;
let owner: Pool;
let admin: Pool;
let ports: MergeTargetPorts;
const operator = randomUUID();
const NOW = new Date();
let counter = 0;

/** A keeper account of its own: each test erases its keepers, so no account is shared between tests. */
async function keeper(): Promise<string> {
  const id = randomUUID();
  await createAccountWithName(owner, id, `Account ${id.slice(0, 8)}`);
  return id;
}

/** A Latin name unique within this database: letters only (species names take letters), one suffix per call. */
const name = (label: string): string => `Accown ${label}${String.fromCharCode(96 + ++counter)}`;

/** A species proposed by `user`, with its review case. */
const proposal = (user: string, label: string): Promise<Proposal> =>
  proposeSpecies(ports, admin, user, name(label));

/** A species proposed by `user` and approved by the operator (the approval is what a take-back reverts). */
const approved = (user: string, label: string): Promise<Proposal> =>
  approvedSpecies({ ports, admin, operator }, user, name(label));

/** The operator merges the proposal `from` into the approved species `into`; the merge alone, no take-back. */
async function merge(from: Proposal, into: Proposal) {
  const merged = await ports.reviews.merge(operator, from.caseId, into.speciesId);
  if (merged === null || typeof merged === "string") throw new Error(String(merged));
  return merged;
}

async function specimen(user: string, speciesId: string, label: string) {
  const r = await ports.specimens.create(user, {
    speciesId,
    name: label,
    marker: null,
    locationId: null,
    caughtAt: "2026-10-04",
  });
  if (typeof r === "string") throw new Error(r);
  return r;
}

/** The keeper requests the deletion, its deadline has passed, and the erasure runs (the job's order: erase). */
const eraseAccount = (id: string) => eraseDueAccount(ports, admin, id, NOW);

beforeAll(async () => {
  created = await createFileDatabase("acc3369");
  owner = openPool(created.ownerUrl);
  owner.on("error", () => undefined);
  admin = openPool(created.fixtureUrl, true);
  await migrate(owner);
  ports = mergeTargetPorts(owner);
  await createAccountWithName(owner, operator, `Operator ${operator.slice(0, 8)}`);
  await assignRole(owner, operator, "operator");
});

afterAll(async () => {
  await Promise.all([owner.end(), admin.end()]);
  await created.drop();
});

describe("US-ACC-04 erasure after a merge of the keeper's own proposal (issue 3369)", () => {
  it("US-ACC-04 a keeper whose own proposal was merged into another species erases the account through erase_account()", async () => {
    const [keeperA, keeperB, keeperC] = [await keeper(), await keeper(), await keeper()];
    const x = await approved(keeperA, "ziel");
    await specimen(keeperA, x.speciesId, "Eigenes Exemplar");
    const p = await proposal(keeperB, "dublette");
    // B has a profile of the target already, so B's profile of the proposal stays on the proposal (the kept case).
    await ports.profiles.update(keeperB, x.speciesId, { ownHints: "B bei X" });
    await ports.profiles.update(keeperB, p.speciesId, { ownHints: "B bleibt auf P" });
    await specimen(keeperB, p.speciesId, "Exemplar von B");
    const q = await proposal(keeperC, "fremd");
    const r = await approved(keeperC, "eigen");
    await merge(p, x);

    expect(await eraseAccount(keeperB)).toEqual({ subject: null });

    expect(await speciesCount(admin, p.speciesId)).toBe(0);
    expect(await accountCount(admin, keeperB)).toBe(0);
    expect(await caseStatus(admin, p.caseId)).toBeUndefined();
    // The merge target and the other keepers' species and cases stay as they were.
    expect(await speciesCount(admin, x.speciesId)).toBe(1);
    expect(await caseStatus(admin, x.caseId)).toBe("reviewed");
    expect(await specimenCount(admin, keeperA)).toBe(1);
    expect(await speciesCount(admin, q.speciesId)).toBe(1);
    expect(await caseStatus(admin, q.caseId)).toBe("proposal");
    expect(await speciesCount(admin, r.speciesId)).toBe(1);
    expect(await caseStatus(admin, r.caseId)).toBe("reviewed");
    expect(await accountCount(admin, keeperC)).toBe(1);
  });

  it("US-ACC-04 a merged species that another keeper's merged case names as its target is erased with its keeper; that case stays merged with the name", async () => {
    const [keeperA, keeperB, keeperC] = [await keeper(), await keeper(), await keeper()];
    const x = await approved(keeperA, "kette");
    const p = await approved(keeperB, "mitte");
    const q = await proposal(keeperC, "ende");
    await merge(q, p);
    expect(
      await ports.reviews.takeBack(operator, p.caseId, "Rücknahme vor der Löschung"),
    ).toMatchObject({ status: "proposal" });
    await merge(p, x);

    expect(await eraseAccount(keeperB)).toEqual({ subject: null });

    expect(await speciesCount(admin, p.speciesId)).toBe(0);
    expect(await caseRow(admin, q.caseId)).toEqual({
      status: "merged",
      merged_into: null,
      name: p.latinName,
    });
    expect(await speciesCount(admin, x.speciesId)).toBe(1);
  });
});

describe("US-ACC-04 the erasure runs as the production-like owner (issue 3369)", () => {
  it("US-ACC-04 the owner role of this database is neither superuser nor BYPASSRLS, so row-level security applies to the erasure", async () => {
    const r = await owner.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
      "select rolsuper, rolbypassrls from pg_roles where rolname = current_user",
    );
    expect(r.rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
  });
});
