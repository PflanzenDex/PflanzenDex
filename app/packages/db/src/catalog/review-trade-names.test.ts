import { randomUUID } from "node:crypto";
import { normalize } from "@pflanzendex/core";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reviewCaseOf } from "../erasure-catalog-fixtures.ts";
import { assignRole, deleteAccountsWithCatalog } from "../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../kernel/index.ts";
import { decideCase, speciesValues } from "./corrections/decision-fixtures.ts";
import { ReviewPostgres, SpeciesPostgres } from "./index.ts";
import type { SpeciesName, SpeciesValues } from "./species/species.ts";

// US-VAR-01 (issue 3484): the review reads the trade names of a proposal with their sources, as the caller's row rules
// allow. A rename of the Latin name keeps the trade names and clears their sources; the history names the trade names the
// rejected values held. Real PostgreSQL (`make db-up`). The trade-name rows are written directly, in the shape the seeds store.
let owner: Pool;
let admin: Pool;
let species: SpeciesPostgres;
let review: ReviewPostgres;
const [keeper, operator, reviewer, stranger] = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
const all = [keeper, operator, reviewer, stranger];
/** Letters only: a name holds no digit. */
const letters = (s: string) => s.replace(/[0-9]/g, (d) => "ghijklmnop"[Number(d)] ?? "q");
const run = letters(randomUUID().slice(0, 6));
let n = 0;
const tag = () => `${run}${letters(String(++n))}`;

const valuesOf = (latin: string): SpeciesValues => ({
  ...speciesValues(latin),
  epithet: null,
  cultivar: null,
  synonyms: [],
});
const namesOf = (latin: string): SpeciesName[] => [
  { field: "latin", display: latin, norm: normalize(latin) },
];

/** A keeper's proposal, still open; returns the species id and its Latin name. */
async function proposal(): Promise<{ id: string; latin: string }> {
  const latin = `Genus ${tag()} proposal`;
  const r = await species.create(keeper, valuesOf(latin), namesOf(latin));
  if (r.kind !== "fresh") throw new Error("duplicate");
  return { id: r.value.id, latin };
}

/** A trade name with the source that states it (FR-BES-29), as the seeds store it. */
async function sourcedTradeName(id: string, name: string): Promise<void> {
  await admin.query(
    `insert into species_name (species_id, field, display, norm, source, link, license, retrieved_on)
     values ($1, 'trade', $2, $3, 'shop', 'https://example.org/sorte', 'CC0-1.0', '2026-12-01')`,
    [id, name, normalize(name)],
  );
}

/** A trade name without a source: the row the keeper's proposal holds before any source is stated. */
async function plainTradeName(id: string, name: string): Promise<void> {
  await admin.query(
    `insert into species_name (species_id, field, display, norm) values ($1, 'trade', $2, $3)`,
    [id, name, normalize(name)],
  );
}

beforeAll(async () => {
  owner = openOwnerPool();
  admin = openFixturePool();
  await migrate(owner);
  species = new SpeciesPostgres(owner);
  review = new ReviewPostgres(owner);
  for (const id of all)
    await withAccount(owner, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  await assignRole(owner, operator, "operator");
  await assignRole(owner, reviewer, "reviewer");
});

afterAll(async () => {
  await deleteAccountsWithCatalog(all);
  await Promise.all([owner.end(), admin.end()]);
});

describe("US-VAR-01 the review reads the trade names of a proposal", () => {
  it("US-VAR-01 the reviewer and the creator read each trade name with its source, a stranger reads none, and no species reads none", async () => {
    const { id } = await proposal();
    const sourced = `Sorte ${tag()}`;
    const plain = `Sorte ${tag()}`;
    await sourcedTradeName(id, sourced);
    await plainTradeName(id, plain);
    const rows = await review.tradeNames(reviewer, [id]);
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        {
          speciesId: id,
          name: sourced,
          source: {
            source: "shop",
            link: "https://example.org/sorte",
            license: "CC0-1.0",
            retrievedOn: "2026-12-01",
          },
        },
        { speciesId: id, name: plain, source: null },
      ]),
    );
    expect(await review.tradeNames(keeper, [id])).toHaveLength(2);
    expect(await review.tradeNames(stranger, [id])).toEqual([]);
    expect(await review.tradeNames(reviewer, [])).toEqual([]);
  });

  it("US-VAR-01 a rename clears the sources of the trade names, and the history names the trade names the rejected values held", async () => {
    const { id, latin } = await proposal();
    const caseId = (await reviewCaseOf(owner, reviewer, id)) ?? "";
    const name = `Sorte ${tag()}`;
    await sourcedTradeName(id, name);
    await decideCase(owner, {
      decider: reviewer,
      viewer: reviewer,
      speciesId: id,
      status: "rejected",
      reason: "Falscher Name",
    });
    const renamed = `Genus ${tag()} renamed`;
    await species.repropose(keeper, id, valuesOf(renamed), namesOf(renamed));
    const [after] = await review.tradeNames(reviewer, [id]);
    expect(after).toEqual({ speciesId: id, name, source: null });
    const [earlier] = await review.reproposals(reviewer, [caseId]);
    expect(earlier?.previousTradeNames).toEqual([name]);
    expect(earlier?.previous.latinName).toBe(latin);
  });
});
