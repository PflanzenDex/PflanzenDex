import { randomUUID } from "node:crypto";
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyRows } from "../../catalog/seeds/seed-apply.ts";
import { caseRow, cultivarRows, mergeTargetPorts } from "../../erasure-merge-target-fixtures.ts";
import type { MergeTargetPorts } from "../../erasure-merge-target-fixtures.ts";
import {
  approvedSpecies,
  cultivarSeedRow,
  eraseDueAccount,
  proposeSpecies,
  standInForCitations,
  standInForEntryMerges,
  standInForTradeNameMove,
} from "../../erasure-merge-target-setup.ts";
import type { Proposal } from "../../erasure-merge-target-setup.ts";
import { assignRole, createAccountWithName } from "../../fixtures.ts";
import {
  createFileDatabase,
  migrate,
  MIGRATIONS_DIRECTORY,
  openPool,
  withAccount,
} from "../../kernel/index.ts";

// US-ACC-04 (assumption, issue 3352): migration 0040 must apply to a database that already holds both states the erasure
// failed on: a merged case whose target the operator took back, and a seed cultivar whose parent was taken back. The
// migration runs as the owner role, which is neither superuser nor BYPASSRLS, with row-level security forced on species:
// its foreign-key validation has to see the taken-back species too. After the migration both erasures succeed.
const BEFORE = "0040";
const MIGRATION = "0040_catalog_merge_target_erasure.sql";

let created: Awaited<ReturnType<typeof createFileDatabase>>;
let owner: Pool;
let admin: Pool;
let ports: MergeTargetPorts;
const madeDirs: string[] = [];
const [keeperA, keeperC, operator, keeperB] = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
const NOW = new Date();
const run = randomUUID()
  .replace(/[0-9-]/g, "")
  .slice(0, 8);
let target: Proposal;
let proposal: Proposal;
let cultivarTarget: Proposal;
const cultivar = (): string => `${cultivarTarget.latinName} 'Albo'`;

/** The take-back as the older schema answers it: the current adapter reads a column of migration 0048. */
async function takeBack(caseId: string): Promise<boolean | undefined> {
  const r = await withAccount(owner, operator, (c) =>
    c.query<{ takenBack: boolean }>(
      `select taken_back as "takenBack" from take_back_approval($1, $2)`,
      [caseId, "Rücknahme vor der Migration"],
    ),
  );
  return r.rows[0]?.takenBack;
}

beforeAll(async () => {
  created = await createFileDatabase("acc3352mig");
  owner = openPool(created.ownerUrl);
  owner.on("error", () => undefined);
  admin = openPool(created.fixtureUrl, true);
  admin.on("error", () => undefined);
  const dir = mkdtempSync(join(tmpdir(), "acc3352mig-"));
  madeDirs.push(dir);
  for (const f of readdirSync(MIGRATIONS_DIRECTORY).filter((n) => n < BEFORE))
    copyFileSync(join(MIGRATIONS_DIRECTORY, f), join(dir, f));
  await migrate(owner, { directory: dir });
  ports = mergeTargetPorts(owner);
  const endStandIn = await standInForEntryMerges(admin);
  const endCitations = await standInForCitations(admin);
  const endMove = await standInForTradeNameMove(admin);
  for (const id of [keeperA, keeperB, keeperC, operator])
    await createAccountWithName(owner, id, `Account ${run} ${id.slice(0, 4)}`);
  await assignRole(owner, operator, "operator");

  // State 1: B's proposal is merged into A's approved species, and the operator takes the approval back.
  target = await approvedSpecies({ ports, admin, operator }, keeperA, `Accmig ziel${run}a`);
  proposal = await proposeSpecies(ports, admin, keeperB, `Accmig dublette${run}b`);
  const merged = await ports.reviews.merge(operator, proposal.caseId, target.speciesId);
  if (merged === null || typeof merged === "string") throw new Error(String(merged));
  expect(await takeBack(target.caseId)).toBe(true);

  // State 2: a seed cultivar names C's species as its parent, and the operator takes that approval back.
  cultivarTarget = await approvedSpecies(
    { ports, admin, operator },
    keeperC,
    `Accmig sorte${run}c`,
  );
  const seeded = await withAccount(owner, operator, (client) =>
    applyRows(client, operator, "V001__acc-3352-cultivar.json", [
      cultivarSeedRow(cultivarTarget.latinName, "Albo"),
    ]),
  );
  expect(seeded.report.created).toBe(1);
  expect(await takeBack(cultivarTarget.caseId)).toBe(true);
  await endStandIn();
  await endCitations();
  await endMove();
}, 120_000);

afterAll(async () => {
  await Promise.all([owner.end(), admin.end()]);
  await created.drop();
  for (const d of madeDirs) rmSync(d, { recursive: true, force: true });
});

describe("US-ACC-04 migration 0040 on a database that holds both stuck states (issue 3352)", () => {
  it("US-ACC-04 migration 0040 applies as the owner role with row-level security on species: its validation sees the taken-back species", async () => {
    const applied = await migrate(owner);
    expect(applied).toContain(MIGRATION);
  });

  it("US-ACC-04 after the migration both erasures succeed: the merged case stays merged with the target's name, the cultivar stays without its parent", async () => {
    expect(await eraseDueAccount(ports, admin, keeperA, NOW)).toEqual({ subject: null });
    expect(await eraseDueAccount(ports, admin, keeperC, NOW)).toEqual({ subject: null });

    expect(await caseRow(admin, proposal.caseId)).toEqual({
      status: "merged",
      merged_into: null,
      name: target.latinName,
    });
    expect(await cultivarRows(admin, cultivar())).toEqual([{ latin: cultivar(), parent: null }]);
  });
});
