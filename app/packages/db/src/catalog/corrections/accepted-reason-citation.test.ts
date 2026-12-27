import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assignRole, createAccountWithName, deleteAccountsWithCatalog } from "../../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool } from "../../kernel/index.ts";
import { provenanceOf } from "../../erasure-catalog-fixtures.ts";
import { CorrectionPostgres } from "../index.ts";
import { approvedSpeciesOf, idOf } from "./decision-fixtures.ts";

// US-BES-16 (issue 3345): an accepted correction without a source cites "keeper correction: <reason>" in full. A reason of
// 500 characters makes a citation of 519 characters (the 19 characters of the prefix), and it must not be cut or refused.
// The limit of 500 stays for every other citation; the database checks both (migration 0038).
let owner: Pool;
let admin: Pool;
let corrections: CorrectionPostgres;
const run = randomUUID().slice(0, 8);
const creator = randomUUID();
const keeper = randomUUID();
const operator = randomUUID();
const reviewer = randomUUID();
const PREFIX = "keeper correction: ";
const LONG_REASON = `long reason ${run} `.padEnd(500, "r");
const VALUE = `Long reason story ${run}`;
let species: string;
let correction: string;

beforeAll(async () => {
  owner = openOwnerPool();
  admin = openFixturePool();
  corrections = new CorrectionPostgres(owner);
  await migrate(owner);
  await createAccountWithName(owner, creator, `Creator ${run}`);
  await createAccountWithName(owner, keeper, `Keeper ${run}`);
  await createAccountWithName(owner, operator, `Operator ${run}`);
  await createAccountWithName(owner, reviewer, `Reviewer ${run}`);
  await assignRole(owner, operator, "operator");
  await assignRole(owner, reviewer, "reviewer");
  species = await approvedSpeciesOf(owner, creator, operator, `Citation reason ${run}`);
  correction = idOf(
    await corrections.create(keeper, {
      speciesId: species,
      field: "botanicalStory",
      proposedValue: VALUE,
      reason: LONG_REASON,
      source: null,
    }),
  );
});

afterAll(async () => {
  await deleteAccountsWithCatalog([creator, keeper, operator, reviewer]);
  await Promise.all([owner.end(), admin.end()]);
});

describe("US-BES-16 an accepted correction without a source cites its whole reason", () => {
  it("US-BES-16 the reason of 500 characters is a valid reason and the reviewer accepts the correction", () => {
    expect(LONG_REASON.length).toBe(500);
  });

  it("US-BES-16 the reviewer accepts the correction without a source, with a 500-character reason", async () => {
    await expect(corrections.accept(reviewer, correction)).resolves.toEqual({
      version: expect.any(Number),
    });
  });

  it("US-BES-16 the citation holds the whole reason: the prefix and 500 characters, 519 in all, not cut", async () => {
    const row = (await provenanceOf(admin, species, "botanical_story")).find(
      (p) => p.value === VALUE,
    );
    expect(row?.citation).toBe(`${PREFIX}${LONG_REASON}`);
    expect(row?.citation?.length).toBe(519);
  });
});

describe("US-BES-16 the 500-character limit still holds for the other citations", () => {
  const insertCitation = (version: number, citation: string) =>
    admin.query(
      `insert into catalog_field_provenance (species_id, field, version, value, origin, citation)
       values ($1, 'botanical_story', $2, 'Limit value', 'community', $3)`,
      [species, version, citation],
    );

  it("US-BES-16 a citation of another source of 501 characters is refused", async () => {
    await expect(insertCitation(90, "c".repeat(501))).rejects.toMatchObject({ code: "23514" });
  });

  it("US-BES-16 a citation of another source of 500 characters is accepted", async () => {
    await expect(insertCitation(91, "e".repeat(500))).resolves.toBeDefined();
  });

  it("US-BES-16 a keeper's citation with the prefix is refused above 519 characters", async () => {
    await expect(insertCitation(92, `${PREFIX}${"d".repeat(501)}`)).rejects.toMatchObject({
      code: "23514",
    });
  });
});
