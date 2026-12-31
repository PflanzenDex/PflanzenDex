import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyRows } from "../../catalog/seeds/seed-apply.ts";
import {
  accountCount,
  caseMergedInto,
  caseRow,
  caseStatus,
  clearMergedTarget,
  cultivarParent,
  cultivarRows,
  dropCareProfile,
  mergeTargetPorts,
  mergeWithoutTarget,
  specimenCount,
  speciesCount,
  unapproveSpecies,
} from "../../erasure-merge-target-fixtures.ts";
import type { MergeTargetPorts } from "../../erasure-merge-target-fixtures.ts";
import {
  approvedSpecies,
  cultivarSeedRow,
  eraseDueAccount,
  proposeSpecies,
} from "../../erasure-merge-target-setup.ts";
import type { Proposal } from "../../erasure-merge-target-setup.ts";
import { assignRole, createAccountWithName } from "../../fixtures.ts";
import { createFileDatabase, migrate, openPool, withAccount } from "../../kernel/index.ts";

// US-ACC-04 (assumption, issue 3352): a keeper whose species another keeper's merged proposal named, or whose species a
// seed cultivar names as its parent, can be erased after the operator takes the approval back. The merged case stays
// decided with the target's Latin name; the cultivar stays without its parent link. Real PostgreSQL, a database of its
// own owned by the test owner role (row-level security applies as in production), erasure through `erase_account()`.
let created: Awaited<ReturnType<typeof createFileDatabase>>;
let owner: Pool;
let admin: Pool;
let ports: MergeTargetPorts;
const [keeperA, keeperB, keeperC, keeperD, operator] = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
const NOW = new Date();
const run = randomUUID()
  .replace(/[0-9-]/g, "")
  .slice(0, 8);
let counter = 0;

/** A species proposed by `user`, with its review case; the name is unique within the run. */
function propose(user: string, label: string): Promise<Proposal> {
  return proposeSpecies(
    ports,
    admin,
    user,
    `Accmerge ${label}${run}${String.fromCharCode(96 + ++counter)}`,
  );
}

/** A species proposed by `user` and approved by the operator (the approval is what the take-back reverts). */
function approvedBy(user: string, label: string): Promise<Proposal> {
  return approvedSpecies(
    { ports, admin, operator },
    user,
    `Accmerge ${label}${run}${String.fromCharCode(96 + ++counter)}`,
  );
}

async function specimen(user: string, speciesId: string, name: string) {
  const r = await ports.specimens.create(user, {
    speciesId,
    name,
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
  created = await createFileDatabase("acc3352");
  owner = openPool(created.ownerUrl);
  owner.on("error", () => undefined);
  admin = openPool(created.fixtureUrl, true);
  await migrate(owner);
  ports = mergeTargetPorts(owner);
  for (const id of [keeperA, keeperB, keeperC, keeperD, operator])
    await createAccountWithName(owner, id, `Account ${run} ${id.slice(0, 4)}`);
  await assignRole(owner, operator, "operator");
});

afterAll(async () => {
  await Promise.all([owner.end(), admin.end()]);
  await created.drop();
});

describe("US-ACC-04 erasure after a take-back: a merged proposal and a seed cultivar keep their data (issue 3352)", () => {
  it("US-ACC-04 the keeper's species, named by another keeper's merged proposal, is taken back and erased; the merged case stays decided with the target's name", async () => {
    const x = await approvedBy(keeperA, "ziel");
    await specimen(keeperA, x.speciesId, "Eigenes Exemplar");
    const p = await propose(keeperB, "dublette");
    await ports.profiles.update(keeperB, x.speciesId, { ownHints: "B bei X" });
    await ports.profiles.update(keeperB, p.speciesId, { ownHints: "B bleibt auf P" });
    const merged = await ports.reviews.merge(operator, p.caseId, x.speciesId);
    if (merged === null || typeof merged === "string") throw new Error(String(merged));
    // B's own profile of the proposal is kept, because B already has one of the target (the kept care profile).
    expect(merged.moved.find((m) => m.kind === "care_profile")).toEqual({
      kind: "care_profile",
      moved: 0,
      kept: 1,
    });
    // B withdraws its profile of X: while B holds one, the take-back refuses (take_back_approval counts it).
    await dropCareProfile(admin, keeperB, x.speciesId);
    expect(
      await ports.reviews.takeBack(operator, x.caseId, "Rücknahme vor der Löschung"),
    ).toMatchObject({ status: "proposal" });

    expect(await eraseAccount(keeperA)).toEqual({ subject: null });

    expect(await speciesCount(admin, x.speciesId)).toBe(0);
    expect(await accountCount(admin, keeperA)).toBe(0);
    expect(await specimenCount(admin, keeperA)).toBe(0);
    // The merged case stays decided as merged, with the target's Latin name, and B keeps its profile of the proposal.
    expect(await caseRow(admin, p.caseId)).toEqual({
      status: "merged",
      merged_into: null,
      name: x.latinName,
    });
    expect(await ports.reviews.listDecided(keeperB, 50)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: p.caseId,
          status: "merged",
          mergedIntoLatinName: x.latinName,
        }),
      ]),
    );
    expect((await ports.profiles.list(keeperB)).map((c) => [c.speciesId, c.ownHints])).toEqual(
      expect.arrayContaining([[p.speciesId, "B bleibt auf P"]]),
    );
  });

  /** A cultivar of `species` that the seed path loads (the operator, under the application role, `writeV`). */
  async function seededCultivarOf(species: Proposal, cultivarName: string): Promise<string> {
    const result = await withAccount(owner, operator, (client) =>
      applyRows(client, operator, `V001__acc-3352-${cultivarName.toLowerCase()}.json`, [
        cultivarSeedRow(species.latinName, cultivarName),
      ]),
    );
    expect(result.report.created).toBe(1);
    const cultivar = `${species.latinName} '${cultivarName}'`;
    expect(await cultivarParent(admin, cultivar)).toBe(species.speciesId);
    return cultivar;
  }

  it("US-ACC-04 US-VAR-03 a species that an approved cultivar is linked to is not taken back; erasure keeps the species and the link", async () => {
    const x = await approvedBy(keeperC, "sorte");
    const cultivar = await seededCultivarOf(x, "Albo");

    expect(await ports.reviews.takeBack(operator, x.caseId, "Rücknahme für die Löschung")).toEqual({
      linkedCultivars: 1,
    });
    expect(await eraseAccount(keeperC)).toEqual({ subject: null });

    expect(await speciesCount(admin, x.speciesId)).toBe(1);
    expect(await cultivarRows(admin, cultivar)).toEqual([{ latin: cultivar, parent: x.speciesId }]);
  });

  it("US-ACC-04 a cultivar that is not approved stays without its link when its species is taken back and erased", async () => {
    const x = await approvedBy(keeperD, "offen");
    const cultivar = await seededCultivarOf(x, "Mint");
    await unapproveSpecies(admin, cultivar);

    expect(
      await ports.reviews.takeBack(operator, x.caseId, "Rücknahme für die Löschung"),
    ).toMatchObject({ status: "proposal" });
    expect(await eraseAccount(keeperD)).toEqual({ subject: null });

    expect(await speciesCount(admin, x.speciesId)).toBe(0);
    expect(await cultivarRows(admin, cultivar)).toEqual([{ latin: cultivar, parent: null }]);
  });
});

describe("US-ACC-04 the guard of a merged case: only the erasure clears its target (issue 3352)", () => {
  it("US-ACC-04 the application role cannot clear the target of a merged case; the case stays merged", async () => {
    const x = await approvedBy(keeperB, "guardx");
    const p = await propose(keeperB, "guardp");
    expect(await ports.reviews.merge(operator, p.caseId, x.speciesId)).toMatchObject({
      reviewCase: { status: "merged", mergedInto: x.speciesId },
    });
    await expect(clearMergedTarget(owner, operator, p.caseId)).rejects.toThrow(
      "Review case is already decided",
    );
    expect(await caseMergedInto(admin, p.caseId)).toBe(x.speciesId);
  });

  it("US-ACC-04 the application role cannot merge a proposal without a target; the proposal stays open", async () => {
    const p = await propose(keeperB, "guardq");
    await expect(mergeWithoutTarget(owner, operator, p.caseId)).rejects.toThrow(
      "Merge target is not an approved species",
    );
    expect(await caseStatus(admin, p.caseId)).toBe("proposal");
  });
});

describe("US-ACC-04 the erasure runs as the production-like owner (issue 3352)", () => {
  it("US-ACC-04 the owner role of this database is neither superuser nor BYPASSRLS, so row-level security applies to the erasure", async () => {
    const r = await owner.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
      "select rolsuper, rolbypassrls from pg_roles where rolname = current_user",
    );
    expect(r.rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
  });
});
