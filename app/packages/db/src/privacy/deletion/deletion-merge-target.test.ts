import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyRows } from "../../catalog/seeds/seed-apply.ts";
import type { SeedRow } from "../../catalog/seeds/seed-types.ts";
import type { SpeciesName, SpeciesValues } from "../../catalog/species/species.ts";
import {
  accountCount,
  caseIdOf,
  caseMergedInto,
  caseRow,
  caseStatus,
  clearMergedTarget,
  cultivarParent,
  cultivarRows,
  dropCareProfile,
  makeErasureDue,
  mergeTargetPorts,
  mergeWithoutTarget,
  specimenCount,
  speciesCount,
} from "../../erasure-merge-target-fixtures.ts";
import type { MergeTargetPorts } from "../../erasure-merge-target-fixtures.ts";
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
const [keeperA, keeperB, keeperC, operator] = [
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

const values = (name: string): SpeciesValues => ({
  latinName: name,
  genus: name.split(" ")[0] ?? name,
  epithet: name.split(" ")[1] ?? null,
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
  etiolationSigns: "Triebe werden lang.",
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: "Kompakter Wuchs.",
  botanicalStory: null,
  source: "RHS",
});
const names = (w: SpeciesValues): SpeciesName[] => [
  { field: "latin", display: w.latinName, norm: w.latinName.toLowerCase() },
];

interface Proposal {
  readonly speciesId: string;
  readonly caseId: string;
  readonly latinName: string;
}

/** A species proposed by `user`, with its review case. */
async function propose(user: string, label: string): Promise<Proposal> {
  const w = {
    ...values(`Accmerge ${label}${run}${String.fromCharCode(96 + ++counter)}`),
    epithet: null,
  };
  const r = await ports.species.create(user, w, names(w));
  if (r.kind !== "fresh") throw new Error("duplicate");
  return {
    speciesId: r.value.id,
    caseId: await caseIdOf(admin, r.value.id),
    latinName: w.latinName,
  };
}

/** A species proposed by `user` and approved by the operator (the approval is what the take-back reverts). */
async function approvedBy(user: string, label: string): Promise<Proposal> {
  const p = await propose(user, label);
  await ports.reviews.decide(operator, p.caseId, "reviewed", null);
  return p;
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
async function eraseAccount(id: string) {
  await ports.deletions.request(id, new Date(NOW.getTime() + 7 * 86_400_000));
  await makeErasureDue(admin, id);
  return ports.deletions.erase(id, NOW);
}

// The source and the row of a cultivar as the seed folder writes them (`seed-runner.test.ts`).
const src = (url: string) => ({
  source: "wikipedia" as const,
  url,
  license: "CC-BY-SA-4.0",
  retrievedOn: "2026-12-01",
});
const cultivarRow = (speciesName: string, name: string): SeedRow => ({
  kind: "cultivar",
  latin: `${speciesName} '${name}'`,
  species: speciesName,
  cultivar: name,
  tradeNames: [],
  german: null,
  english: null,
  familyLatin: null,
  familyGerman: null,
  synonyms: [],
  gbifAcceptedKey: null,
  sources: { latin: src("https://en.wikipedia.org/wiki/Monstera_deliciosa") },
});

beforeAll(async () => {
  created = await createFileDatabase("acc3352");
  owner = openPool(created.ownerUrl);
  owner.on("error", () => undefined);
  admin = openPool(created.fixtureUrl, true);
  await migrate(owner);
  ports = mergeTargetPorts(owner);
  for (const id of [keeperA, keeperB, keeperC, operator])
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

  it("US-ACC-04 a cultivar the seed path linked to the keeper's species stays without that link when the species is taken back and erased", async () => {
    const x = await approvedBy(keeperC, "sorte");
    // The seed writes its rows as the operator under the application role (`writeV` in seed-runner.ts).
    const result = await withAccount(owner, operator, (client) =>
      applyRows(client, operator, "V001__acc-3352-cultivar.json", [
        cultivarRow(x.latinName, "Albo"),
      ]),
    );
    expect(result.report.created).toBe(1);
    const cultivar = `${x.latinName} 'Albo'`;
    expect(await cultivarParent(admin, cultivar)).toBe(x.speciesId);

    expect(
      await ports.reviews.takeBack(operator, x.caseId, "Rücknahme für die Löschung"),
    ).toMatchObject({ status: "proposal" });
    expect(await eraseAccount(keeperC)).toEqual({ subject: null });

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
