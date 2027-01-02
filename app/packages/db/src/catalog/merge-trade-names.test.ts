import { randomUUID } from "node:crypto";
import { normalize } from "@pflanzendex/core";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reviewCaseOf } from "../erasure-catalog-fixtures.ts";
import { assignRole, deleteAccountsWithCatalog } from "../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../kernel/index.ts";
import { decideCase, idOf, speciesValues } from "./corrections/decision-fixtures.ts";
import { CorrectionPostgres, ReviewPostgres, SpeciesPostgres } from "./index.ts";
import type { SpeciesName, SpeciesValues } from "./species/species.ts";

// US-VAR-01 (issue 3483): merging a proposal moves its trade names, with their sources, to the entry it is merged into.
// Only a reviewer moves them, and only for a case that is merged into that very target (P-04). Real PostgreSQL
// (`make db-up`). The trade-name rows with a source are written here directly, in the shape the seeds store.
let owner: Pool;
let admin: Pool;
let species: SpeciesPostgres;
let store: CorrectionPostgres;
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

const valuesOf = (latin: string, cultivar: string | null): SpeciesValues => ({
  ...speciesValues(latin),
  epithet: null,
  cultivar,
});
const namesOf = (latin: string): SpeciesName[] => [
  { field: "latin", display: latin, norm: normalize(latin) },
];

/** An approved cultivar entry of the keeper: the target a merge points at. */
async function approved(name: string): Promise<string> {
  const latin = `Genus ${tag()} '${name}'`;
  const r = await species.create(keeper, valuesOf(latin, name), namesOf(latin));
  if (r.kind !== "fresh") throw new Error("duplicate");
  await decideCase(owner, {
    decider: operator,
    viewer: operator,
    speciesId: r.value.id,
    status: "reviewed",
    reason: null,
  });
  return r.value.id;
}

/** A keeper's proposal, still open; returns the species id and the review case id. */
async function proposal(): Promise<{ speciesId: string; caseId: string }> {
  const latin = `Genus ${tag()} proposal`;
  const r = await species.create(keeper, valuesOf(latin, null), namesOf(latin));
  if (r.kind !== "fresh") throw new Error("duplicate");
  return { speciesId: r.value.id, caseId: (await reviewCaseOf(owner, reviewer, r.value.id)) ?? "" };
}

/** A trade name with the source that states it (FR-BES-29), as the seeds store it. */
async function sourcedTradeName(id: string, name: string): Promise<void> {
  await admin.query(
    `insert into species_name (species_id, field, display, norm, source, link, license, retrieved_on)
     values ($1, 'trade', $2, $3, 'shop', 'https://example.org/sorte', 'CC0-1.0', '2026-12-01')`,
    [id, name, normalize(name)],
  );
}

/** A trade name no other test uses. */
const tradeName = () => `Fol ${tag()}`;

interface NameRow {
  display: string;
  norm: string;
  source: string | null;
  link: string | null;
  license: string | null;
  retrievedOn: string | null;
}

/** The trade-name rows of a species, with their source columns. */
async function tradeRows(id: string): Promise<NameRow[]> {
  const r = await admin.query<NameRow>(
    `select display, norm, source, link, license, to_char(retrieved_on, 'YYYY-MM-DD') as "retrievedOn"
       from species_name where species_id = $1 and field = 'trade' order by norm`,
    [id],
  );
  return r.rows;
}

/** The move as the given account calls it; the error of a refusal is the promise's rejection. */
const move = (userId: string, from: string, into: string) =>
  withAccount(owner, userId, (c) =>
    c.query("select review_move_trade_names($1, $2)", [from, into]),
  );

beforeAll(async () => {
  owner = openOwnerPool();
  admin = openFixturePool();
  await migrate(owner);
  species = new SpeciesPostgres(owner);
  store = new CorrectionPostgres(owner);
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

describe("US-VAR-01 a merged proposal moves its trade names to the target (issue 3483)", () => {
  it("US-VAR-01 merging a proposal moves its trade names with their sources to the target and leaves none on the proposal", async () => {
    const target = await approved("Into");
    const p = await proposal();
    const name = tradeName();
    await sourcedTradeName(p.speciesId, name);
    const outcome = await review.merge(reviewer, p.caseId, target);
    expect(outcome).not.toBeNull();
    expect(await tradeRows(target)).toEqual([
      {
        display: name,
        norm: normalize(name),
        source: "shop",
        link: "https://example.org/sorte",
        license: "CC0-1.0",
        retrievedOn: "2026-12-01",
      },
    ]);
    expect(await tradeRows(p.speciesId)).toEqual([]);
  });

  it("US-VAR-01 after the move the target answers the same trade name with no_change, not name_taken", async () => {
    const target = await approved("Same");
    const p = await proposal();
    const name = tradeName();
    await sourcedTradeName(p.speciesId, name);
    await review.merge(reviewer, p.caseId, target);
    const c = await store.create(keeper, {
      speciesId: target,
      field: "tradeName",
      proposedValue: name,
      norm: normalize(name),
      reason: "Nursery label",
      source: null,
    });
    expect(await store.accept(reviewer, idOf(c))).toBe("no_change");
  });

  it("US-VAR-01 the keeper who created the proposal and a stranger cannot move its trade names: only a reviewer moves them (P-04)", async () => {
    const target = await approved("Guarded");
    const p = await proposal();
    const name = tradeName();
    await sourcedTradeName(p.speciesId, name);
    await expect(move(keeper, p.speciesId, target)).rejects.toThrow("not a reviewer");
    await expect(move(stranger, p.speciesId, target)).rejects.toThrow("not a reviewer");
    expect((await tradeRows(p.speciesId)).map((x) => x.norm)).toEqual([normalize(name)]);
    expect(await tradeRows(target)).toEqual([]);
  });

  it("US-VAR-01 a reviewer cannot move trade names of a case that is not merged into that target, before or after the merge (issue 3483)", async () => {
    const first = await approved("First");
    const second = await approved("Second");
    const p = await proposal();
    const name = tradeName();
    await sourcedTradeName(p.speciesId, name);
    await expect(move(reviewer, p.speciesId, first)).rejects.toThrow("no merge into the target");
    expect((await tradeRows(p.speciesId)).map((x) => x.norm)).toEqual([normalize(name)]);
    await review.merge(reviewer, p.caseId, first);
    await expect(move(reviewer, p.speciesId, second)).rejects.toThrow("no merge into the target");
    expect((await tradeRows(first)).map((x) => x.norm)).toEqual([normalize(name)]);
    expect(await tradeRows(second)).toEqual([]);
  });
});
