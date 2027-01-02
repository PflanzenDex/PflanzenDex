import type { Pool } from "pg";
import type { SeedRow, SpeciesName, SpeciesValues } from "./catalog/index.ts";
import {
  caseIdOf,
  makeErasureDue,
  type MergeTargetPorts,
} from "./erasure-merge-target-fixtures.ts";

// Setup of the merge-target erasure tests (US-ACC-04, issue 3352): species, proposals, approvals, seed rows and the
// due erasure. The checks that read the tables live in erasure-merge-target-fixtures.ts (AB-9, as there).

export interface Proposal {
  readonly speciesId: string;
  readonly caseId: string;
  readonly latinName: string;
}

/** The ports, the superuser pool and the operator of a merge-target test. */
interface MergeTargetSetup {
  readonly ports: MergeTargetPorts;
  readonly admin: Pool;
  readonly operator: string;
}

/** The catalog form's values of a species; the tests read the Latin name only. */
function speciesValues(name: string): SpeciesValues {
  return {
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
  };
}

const speciesNames = (w: SpeciesValues): SpeciesName[] => [
  { field: "latin", display: w.latinName, norm: w.latinName.toLowerCase() },
];

/** A species proposed by `user`, with its review case. */
export async function proposeSpecies(
  ports: MergeTargetPorts,
  admin: Pool,
  user: string,
  latinName: string,
): Promise<Proposal> {
  const w = { ...speciesValues(latinName), epithet: null };
  const r = await ports.species.create(user, w, speciesNames(w));
  if (r.kind !== "fresh") throw new Error("duplicate");
  return { speciesId: r.value.id, caseId: await caseIdOf(admin, r.value.id), latinName };
}

/** A species proposed by `user` and approved by the operator (the approval is what the take-back reverts). */
export async function approvedSpecies(
  setup: MergeTargetSetup,
  user: string,
  latinName: string,
): Promise<Proposal> {
  const p = await proposeSpecies(setup.ports, setup.admin, user, latinName);
  await setup.ports.reviews.decide(setup.operator, p.caseId, "reviewed", null);
  return p;
}

/** A cultivar entry without a species, proposed by `user` and approved: the entry a keeper's own proposal becomes. */
export async function approvedCultivar(
  setup: MergeTargetSetup,
  user: string,
  speciesName: string,
  cultivar: string,
): Promise<Proposal> {
  const latinName = `${speciesName} '${cultivar}'`;
  const w = { ...speciesValues(latinName), epithet: null, cultivar };
  const r = await setup.ports.species.create(user, w, speciesNames(w));
  if (r.kind !== "fresh") throw new Error("duplicate");
  const caseId = await caseIdOf(setup.admin, r.value.id);
  await setup.ports.reviews.decide(setup.operator, caseId, "reviewed", null);
  return { speciesId: r.value.id, caseId, latinName };
}

/** A cultivar row as the seed folder writes it (`seed-runner.test.ts`). */
export function cultivarSeedRow(speciesName: string, name: string): SeedRow {
  return {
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
    sources: {
      latin: {
        source: "wikipedia",
        url: "https://en.wikipedia.org/wiki/Monstera_deliciosa",
        license: "CC-BY-SA-4.0",
        retrievedOn: "2026-12-01",
      },
    },
  };
}

/**
 * The current reads of a species name the record of an entry merge (migration 0048, US-VAR-03). A test that seeds an
 * older schema through the current adapters stands an empty table in and drops it before the migrations run.
 */
export async function standInForEntryMerges(admin: Pool): Promise<() => Promise<void>> {
  await admin.query(
    `create table catalog_merge (from_species_id uuid, into_species_id uuid, former_name text,
       former_german_name text, merged_at timestamptz);
     grant select on catalog_merge to pflanzendex_app`,
  );
  return async () => {
    await admin.query("drop table catalog_merge");
  };
}

/**
 * The citation columns of a species name (migration 0045, US-VAR-01) that the species read selects. A test that seeds an
 * older schema through the current adapters stands them in, as `standInForEntryMerges` does, and drops them before the
 * later migrations add them.
 */
export async function standInForCitations(admin: Pool): Promise<() => Promise<void>> {
  await admin.query(
    `alter table species_name add column source text, add column link text, add column license text,
       add column retrieved_on date`,
  );
  return async () => {
    await admin.query(
      "alter table species_name drop column source, drop column link, drop column license, drop column retrieved_on",
    );
  };
}

/**
 * The trade-name move of a merge (migration 0061, US-VAR-01): a test that seeds an older schema through the current
 * adapters stands it in as a no-op, as `standInForCitations` does, and drops it before the later migration adds it.
 */
export async function standInForTradeNameMove(admin: Pool): Promise<() => Promise<void>> {
  await admin.query(
    `create function review_move_trade_names(p_from uuid, p_into uuid) returns integer
       language sql as $$ select 0 $$`,
  );
  return async () => {
    await admin.query("drop function review_move_trade_names(uuid, uuid)");
  };
}

/** The keeper requests the deletion, its deadline has passed, and the erasure runs (the job's order: erase). */
export async function eraseDueAccount(
  ports: MergeTargetPorts,
  admin: Pool,
  accountId: string,
  now: Date,
) {
  await ports.deletions.request(accountId, new Date(now.getTime() + 7 * 86_400_000));
  await makeErasureDue(admin, accountId);
  return ports.deletions.erase(accountId, now);
}
