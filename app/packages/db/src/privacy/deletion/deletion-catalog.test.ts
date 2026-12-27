import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAccountWithName, assignRole } from "../../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool } from "../../kernel/index.ts";
import { CorrectionPostgres, ReviewPostgres, SpeciesPostgres } from "../../catalog/index.ts";
import type { SpeciesValues } from "../../catalog/species/species.ts";
import {
  correctionsOfAccount,
  correctionsWithIds,
  deleteSpecies,
  needleHits,
  openCorrectionCount,
  provenanceOf,
  reviewCaseOf,
  votesOf,
} from "../../erasure-catalog-fixtures.ts";
import { AccountDeletionPostgres } from "./deletion.ts";

// US-ACC-04 US-BES-14 US-BES-16 (decided 2026-12-27, ADR 0027 and ADR 0030; issue 3332): erasing a keeper keeps the
// corrections the reviewers accepted, with their values and their sources. The reason the keeper typed is replaced by
// the neutral citation "keeper correction" in every provenance row that carries it, including the copies a revert made.
// The open and the rejected proposals and every vote of the keeper go with the account. No name and no id of the keeper
// is shown to anybody else, and a living keeper's reason stays as it is.
let owner: Pool;
let admin: Pool;
let deletions: AccountDeletionPostgres;
let corrections: CorrectionPostgres;
const run = randomUUID().slice(0, 8);
const NOW = new Date();
const gone = randomUUID(); // the keeper who is deleted
const living = randomUUID(); // a keeper who stays; creates the species and has two corrections of its own
const reviewer = randomUUID();
const operator = randomUUID();
const GONE_NAME = `Erased Keeper ${run}`;
const LIVING_NAME = `Living Keeper ${run}`;
const REASON = {
  acceptedNoSource: `erased reason without source ${run}`,
  acceptedWithSource: `erased reason with source ${run}`,
  rejected: `erased reason rejected ${run}`,
  open: `erased reason still open ${run}`,
  livingAccepted: `living reason accepted ${run}`,
  livingOpen: `living reason still open ${run}`,
};
const SOURCE = `Erased source book ${run} p. 4`;
const VALUE = {
  germanNameGone: `Gone name ${run}`,
  germanNameLiving: `Living name ${run}`,
  familyGone: `Erasedfamily${run}`,
  familyLiving: `Livingfamily${run}`,
  storyOpen: `Open story ${run}`,
};

let species: string;
let ids: { acceptedNoSource: string; acceptedWithSource: string; livingOpen: string; open: string };
let revertCopyVersion: number;

const values = (latinName: string): SpeciesValues => ({
  latinName,
  genus: latinName.split(" ")[0] ?? latinName,
  epithet: latinName.split(" ")[1] ?? null,
  cultivar: null,
  germanName: "Start",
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
  etiolationSigns: "Long, thin shoots.",
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: "Compact growth.",
  botanicalStory: null,
  source: null,
});

/** An approved species of the living keeper; the operator approves it like in the running app. */
async function approvedSpecies(name: string): Promise<string> {
  const r = await new SpeciesPostgres(owner).create(living, values(name), [
    { field: "latin", display: name, norm: name.toLowerCase() },
  ]);
  if (r.kind !== "fresh") throw new Error("duplicate species");
  const caseId = await reviewCaseOf(owner, operator, r.value.id);
  if (!(await new ReviewPostgres(owner).decide(operator, caseId ?? "", "reviewed", null)))
    throw new Error("approval failed");
  return r.value.id;
}

/** The id of a stored correction; a duplicate points to the open one, which the tests never propose twice. */
function idOf(r: Awaited<ReturnType<CorrectionPostgres["create"]>>): string {
  if (!("id" in r)) throw new Error("the correction was not stored");
  return r.id;
}

const provenance = (field: string) => provenanceOf(admin, species, field);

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
  await createAccountWithName(owner, gone, GONE_NAME);
  await createAccountWithName(owner, living, LIVING_NAME);
  await createAccountWithName(owner, reviewer, `Reviewer ${run}`);
  await createAccountWithName(owner, operator, `Operator ${run}`);
  await assignRole(owner, operator, "operator");
  await assignRole(owner, reviewer, "reviewer");
  species = await approvedSpecies(`Erasure e${run}`);

  // The keeper's accepted corrections: one without a source, one with a source (the source of a correction stays).
  const noSource = idOf(
    await corrections.create(gone, {
      speciesId: species,
      field: "germanName",
      proposedValue: VALUE.germanNameGone,
      reason: REASON.acceptedNoSource,
      source: null,
    }),
  );
  await corrections.accept(reviewer, noSource);
  const withSource = idOf(
    await corrections.create(gone, {
      speciesId: species,
      field: "familyLatin",
      proposedValue: VALUE.familyGone,
      reason: REASON.acceptedWithSource,
      source: SOURCE,
    }),
  );
  await corrections.accept(reviewer, withSource);

  // The living keeper's accepted correction on the same field, with a reason of its own.
  const livingAccepted = idOf(
    await corrections.create(living, {
      speciesId: species,
      field: "germanName",
      proposedValue: VALUE.germanNameLiving,
      reason: REASON.livingAccepted,
      source: null,
    }),
  );
  await corrections.accept(reviewer, livingAccepted);

  // A revert before the deletion copies the keeper's value and its citation (the reason) into a new version.
  const found = (await provenance("german_name")).find((p) => p.value === VALUE.germanNameGone);
  if (!found) throw new Error("the accepted value has no provenance row");
  const reverted = await corrections.revert(reviewer, species, "germanName", found.version);
  if (typeof reverted !== "object") throw new Error("the revert did not copy the value");
  revertCopyVersion = reverted.version;

  // The keeper's rejected and open proposals, and the votes of both sides.
  const rejected = idOf(
    await corrections.create(gone, {
      speciesId: species,
      field: "botanicalStory",
      proposedValue: `Rejected story ${run}`,
      reason: REASON.rejected,
      source: null,
    }),
  );
  await corrections.reject(reviewer, rejected, `Not enough ${run}`);
  const open = idOf(
    await corrections.create(gone, {
      speciesId: species,
      field: "botanicalStory",
      proposedValue: VALUE.storyOpen,
      reason: REASON.open,
      source: null,
    }),
  );
  const livingOpen = idOf(
    await corrections.create(living, {
      speciesId: species,
      field: "familyLatin",
      proposedValue: VALUE.familyLiving,
      reason: REASON.livingOpen,
      source: null,
    }),
  );
  await corrections.vote(gone, livingOpen, "confirm"); // the keeper's own vote on another keeper's correction
  await corrections.vote(living, open, "dispute"); // another keeper's vote on the keeper's open correction
  ids = { acceptedNoSource: noSource, acceptedWithSource: withSource, livingOpen, open };

  await deletions.request(gone, new Date(NOW.getTime() + 7 * 86_400_000));
  await makeDue(gone);
  expect(await deletions.erase(gone, NOW)).toEqual({ subject: null });
});

afterAll(async () => {
  await deleteSpecies(admin, species);
  await admin.query("delete from account where id = any($1)", [[gone, living, reviewer, operator]]);
  await Promise.all([owner.end(), admin.end()]);
});

describe("US-ACC-04 US-BES-16 the keeper's open and rejected proposals and votes go with the account", () => {
  it("US-ACC-04 the corrections of the deleted keeper are gone, and so are the votes on them and of the keeper", async () => {
    expect(await correctionsOfAccount(admin, gone)).toBe(0);
    expect(
      await correctionsWithIds(admin, [ids.acceptedNoSource, ids.acceptedWithSource, ids.open]),
    ).toBe(0);
    expect(await votesOf(admin, gone, [ids.open, ids.acceptedNoSource])).toBe(0);
  });

  it("US-ACC-04 the living keeper's open correction stays", async () => {
    expect(await openCorrectionCount(admin, ids.livingOpen)).toBe(1);
  });
});

describe("US-BES-14 US-BES-16 the accepted values and their sources stay; the reason becomes neutral", () => {
  it("US-BES-16 the accepted value without a source keeps its value and the citation 'keeper correction'", async () => {
    const rows = await provenance("german_name");
    expect(rows.find((p) => p.value === VALUE.germanNameGone)).toMatchObject({
      citation: "keeper correction",
    });
  });

  it("US-BES-14 the revert copy made before the deletion is neutral too (the same value, no reason)", async () => {
    const rows = await provenance("german_name");
    expect(rows.find((p) => p.version === revertCopyVersion)).toMatchObject({
      value: VALUE.germanNameGone,
      citation: "keeper correction",
    });
  });

  it("US-BES-14 the accepted correction with a source keeps its value and its source as the citation", async () => {
    const rows = await provenance("family_latin");
    expect(rows.find((p) => p.value === VALUE.familyGone)).toMatchObject({ citation: SOURCE });
  });

  it("US-ACC-04 the living keeper's reason stays in its own provenance row", async () => {
    const rows = await provenance("german_name");
    expect(rows.find((p) => p.value === VALUE.germanNameLiving)).toMatchObject({
      citation: `keeper correction: ${REASON.livingAccepted}`,
    });
  });
});

describe("US-BES-16 nothing of the deleted keeper is shown to other keepers", () => {
  it("US-BES-16 the reason of the deleted keeper is in no column of any table of the database", async () => {
    const needles = [...Object.values(REASON).slice(0, 4), GONE_NAME];
    expect(await needleHits(admin, needles)).toEqual([]);
  });

  it("US-BES-16 the history of a field carries neither the id nor the name of the deleted keeper", async () => {
    for (const field of ["germanName", "familyLatin"] as const) {
      const history = await corrections.history(living, species, field);
      const json = JSON.stringify(history);
      expect(json).not.toContain(gone);
      expect(json).not.toContain(GONE_NAME);
      expect(json).not.toContain(REASON.acceptedNoSource);
      expect(json).not.toContain(REASON.acceptedWithSource);
    }
  });

  it("US-BES-16 the open corrections of the species carry neither the deleted keeper nor its open proposal", async () => {
    const open = await corrections.listForSpecies(living, species);
    const json = JSON.stringify(open);
    expect(json).not.toContain(gone);
    expect(json).not.toContain(GONE_NAME);
    expect(json).not.toContain(REASON.open);
    expect(open?.map((c) => c.id)).toEqual([ids.livingOpen]);
  });
});
