import { randomUUID } from "node:crypto";
import { careProfileView } from "@pflanzendex/core";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  caseRow,
  dropCareProfile,
  mergeTargetPorts,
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

// US-BES-10 (issue 3370): a keeper's care profile kept on a proposal that a reviewer merged into species X stays visible
// when X is gone for the keeper, because the operator took X's approval back or X's creator erased the account. The kept
// card then names the Latin name the merge stored and nothing else of X (P-05, P-10). Real PostgreSQL through the real
// ports and `careProfileView`, the way the API route reads it (`care-profile-routes.ts`). Every test makes its own
// accounts: an erasure removes its account, and a kept profile of an earlier test would show in a later view.
let created: Awaited<ReturnType<typeof createFileDatabase>>;
let owner: Pool;
let admin: Pool;
let ports: MergeTargetPorts;
const operator = randomUUID();
const NOW = new Date();
const run = randomUUID()
  .replace(/[0-9-]/g, "")
  .slice(0, 8);
let counter = 0;

/** A fresh account of this run; the label only names it in the database. */
async function newAccount(label: string): Promise<string> {
  const id = randomUUID();
  await createAccountWithName(owner, id, `Account ${run} ${label}`);
  return id;
}

/** A species proposed by `user`, with its review case; the name is unique within the run. */
function propose(user: string, label: string): Promise<Proposal> {
  return proposeSpecies(
    ports,
    admin,
    user,
    `Bes3370 ${label}${run}${String.fromCharCode(96 + ++counter)}`,
  );
}

/** A species proposed by `user` and approved by the operator (the approval is what the take-back reverts). */
function approvedBy(user: string, label: string): Promise<Proposal> {
  return approvedSpecies(
    { ports, admin, operator },
    user,
    `Bes3370 ${label}${run}${String.fromCharCode(96 + ++counter)}`,
  );
}

/** The keeper requests the deletion, its deadline has passed, and the erasure runs (the job's order: erase). */
const eraseAccount = (id: string) => eraseDueAccount(ports, admin, id, NOW);

/**
 * The keeper's care profile view as the API reads it: the species, the profiles and the merge port of the adapters. The
 * zones are an empty list: the light zone is not under test here, and the catalog layer may not import the light module.
 */
const view = (userId: string) =>
  careProfileView(
    {
      specimens: ports.specimens,
      species: ports.species,
      profiles: ports.profiles,
      zones: { list: async () => [] },
      merged: ports.species,
    },
    userId,
  );

/**
 * The keeper proposes P, holds a profile of P and of X, and the operator merges P into X: the keeper's profile of P
 * stays, because the keeper already had one of X (the kept care profile). The keeper's profile of X stays too.
 */
async function mergeKept(keeper: string, x: Proposal, label: string): Promise<Proposal> {
  const p = await propose(keeper, label);
  await ports.profiles.update(keeper, x.speciesId, { ownHints: "bei X" });
  await ports.profiles.update(keeper, p.speciesId, { ownHints: "bleibt auf P" });
  const merged = await ports.reviews.merge(operator, p.caseId, x.speciesId);
  if (merged === null || typeof merged === "string") throw new Error(String(merged));
  return p;
}

beforeAll(async () => {
  created = await createFileDatabase("bes3370");
  owner = openPool(created.ownerUrl);
  owner.on("error", () => undefined);
  admin = openPool(created.fixtureUrl, true);
  await migrate(owner);
  ports = mergeTargetPorts(owner);
  await createAccountWithName(owner, operator, `Account ${run} operator`);
  await assignRole(owner, operator, "operator");
});

afterAll(async () => {
  await Promise.all([owner.end(), admin.end()]);
  await created.drop();
});

describe("US-BES-10 a care profile kept on a merged proposal names its visible target (issue 3370)", () => {
  it("US-BES-10 while the target stays visible, the kept profile names it with the merged marker", async () => {
    const creator = await newAccount("ersteller");
    const keeper = await newAccount("dublette");
    const x = await approvedBy(creator, "sichtbar");
    const p = await mergeKept(keeper, x, "dublette");

    const entry = (await view(keeper)).find((e) => e.speciesId === p.speciesId);
    expect(entry).toMatchObject({
      speciesName: x.latinName,
      mergedInto: { speciesId: x.speciesId, speciesName: x.latinName },
      notice: { code: "proposal_merged" },
    });
  });
});

describe("US-BES-10 a care profile kept on a merged proposal stays when its target is gone (P-10, issue 3370)", () => {
  it("US-BES-10 the operator takes the target back: the kept card names the stored Latin name and nothing else of the target", async () => {
    const creator = await newAccount("ersteller");
    const keeper = await newAccount("dublette");
    const x = await approvedBy(creator, "zurueck");
    const p = await mergeKept(keeper, x, "dublette");
    // The take-back refuses while the keeper holds a profile of X (take_back_approval counts it).
    await dropCareProfile(admin, keeper, x.speciesId);
    expect(
      await ports.reviews.takeBack(operator, x.caseId, "Rücknahme für die Prüfung"),
    ).toMatchObject({ status: "proposal" });

    expect(await ports.species.mergedInto(keeper, p.speciesId)).toEqual({
      id: null,
      latinName: x.latinName,
      cultivar: false,
    });
    const entries = await view(keeper);
    expect(entries.map((e) => e.speciesId)).toEqual([p.speciesId]);
    expect(entries[0]).toMatchObject({
      speciesId: p.speciesId,
      speciesName: x.latinName,
      speciesLatinName: x.latinName,
      speciesGermanName: null,
      activeSpecimens: 0,
      wateringHint: null,
      mergedInto: null,
      notice: { code: "merged_target_gone" },
      deviates: true,
    });
    expect(entries[0]?.profile.ownHints.own).toBe("bleibt auf P");
    expect(JSON.stringify(entries)).not.toContain(x.speciesId);
  });

  it("US-BES-10 the creator of the target erases the account: the merge case loses its link, the kept card keeps the stored name", async () => {
    const creator = await newAccount("geloescht");
    const keeper = await newAccount("dublette");
    const x = await approvedBy(creator, "geloescht");
    const p = await mergeKept(keeper, x, "dublette");
    await dropCareProfile(admin, keeper, x.speciesId);
    expect(
      await ports.reviews.takeBack(operator, x.caseId, "Rücknahme für die Löschung"),
    ).toMatchObject({ status: "proposal" });
    expect(await eraseAccount(creator)).toEqual({ subject: null });

    expect(await speciesCount(admin, x.speciesId)).toBe(0);
    expect(await caseRow(admin, p.caseId)).toEqual({
      status: "merged",
      merged_into: null,
      name: x.latinName,
    });
    const entries = await view(keeper);
    expect(entries.map((e) => e.speciesId)).toEqual([p.speciesId]);
    expect(entries[0]).toMatchObject({
      speciesName: x.latinName,
      speciesLatinName: x.latinName,
      speciesGermanName: null,
      mergedInto: null,
      notice: { code: "merged_target_gone" },
    });
    expect(entries[0]?.profile.ownHints.own).toBe("bleibt auf P");
    expect(JSON.stringify(entries)).not.toContain(x.speciesId);
  });

  it("US-BES-10 a reviewer who proposed the kept proposal gets the gone card without the target's id (P-05)", async () => {
    // The reviewer reads foreign open proposals by row rule, so the target is readable for it; the app's visibility
    // (VISIBLE) still hides the taken-back target, so its id must stay out of the card.
    const reviewer = await newAccount("pruefer");
    await assignRole(owner, reviewer, "operator");
    const creator = await newAccount("ersteller");
    const x = await approvedBy(creator, "pruefer");
    const p = await mergeKept(reviewer, x, "pruefer-dublette");
    await dropCareProfile(admin, reviewer, x.speciesId);
    expect(
      await ports.reviews.takeBack(operator, x.caseId, "Rücknahme für den Prüfer"),
    ).toMatchObject({ status: "proposal" });

    // The port itself hides the id: the reviewer reads the target by row rule, but the app does not show it.
    expect(await ports.species.mergedInto(reviewer, p.speciesId)).toEqual({
      id: null,
      latinName: x.latinName,
      cultivar: false,
    });
    const entries = await view(reviewer);
    expect(entries.map((e) => e.speciesId)).toEqual([p.speciesId]);
    expect(entries[0]).toMatchObject({
      speciesName: x.latinName,
      speciesGermanName: null,
      mergedInto: null,
      notice: { code: "merged_target_gone" },
    });
    expect(JSON.stringify(entries)).not.toContain(x.speciesId);
  });
});
