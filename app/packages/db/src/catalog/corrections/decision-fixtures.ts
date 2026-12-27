import type { Pool } from "pg";
import { reviewCaseOf } from "../../erasure-catalog-fixtures.ts";
import { ReviewPostgres, SpeciesPostgres } from "../index.ts";
import type { SpeciesValues } from "../species/species.ts";

// Setup of the tests of corrections and their decisions (US-BES-16, US-ACC-04): species created the way the running app
// creates them, and approved by an operator or a reviewer. Tests write no catalog SQL of their own (AB-9).

export const speciesValues = (latinName: string): SpeciesValues => ({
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

/** A new species of `creator`; its review case is open until a reviewer or an operator decides it. */
export async function createSpecies(
  owner: Pool,
  creator: string,
  latinName: string,
): Promise<string> {
  const r = await new SpeciesPostgres(owner).create(creator, speciesValues(latinName), [
    { field: "latin", display: latinName, norm: latinName.toLowerCase() },
  ]);
  if (r.kind !== "fresh") throw new Error("duplicate species");
  return r.value.id;
}

export interface CaseDecision {
  /** The account that decides (the reviewer or the operator). */
  decider: string;
  /** The account that reads the case to find its id (the decider itself in most tests). */
  viewer: string;
  speciesId: string;
  status: "reviewed" | "rejected";
  reason: string | null;
}

/** Decides the review case of a species through the reviewer's account (the connection the running app uses). */
export async function decideCase(owner: Pool, d: CaseDecision): Promise<void> {
  const caseId = await reviewCaseOf(owner, d.viewer, d.speciesId);
  if (!(await new ReviewPostgres(owner).decide(d.decider, caseId ?? "", d.status, d.reason)))
    throw new Error("the review case was not decided");
}

/** A species of `creator`, approved by `operator` the way the running app approves it. */
export async function approvedSpeciesOf(
  owner: Pool,
  creator: string,
  operator: string,
  latinName: string,
): Promise<string> {
  const id = await createSpecies(owner, creator, latinName);
  await decideCase(owner, {
    decider: operator,
    viewer: operator,
    speciesId: id,
    status: "reviewed",
    reason: null,
  });
  return id;
}

/** The id of a stored correction; a duplicate is an error in these tests. */
export function idOf(r: { id: string } | { duplicate: string }): string {
  if (!("id" in r)) throw new Error("the correction was not stored");
  return r.id;
}
