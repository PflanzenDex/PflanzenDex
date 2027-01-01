import { randomUUID } from "node:crypto";
import { normalize } from "@pflanzendex/core";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decideCase, idOf, speciesValues } from "../../catalog/corrections/decision-fixtures.ts";
import { CorrectionPostgres, SpeciesPostgres } from "../../catalog/index.ts";
import { makeErasureDue } from "../../erasure-merge-target-fixtures.ts";
import { assignRole, deleteAccountsWithCatalog } from "../../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool } from "../../kernel/index.ts";
import { AccountDeletionPostgres } from "./deletion.ts";

// US-VAR-01 (issue 3440), FR-BES-21, P-05: erasing a keeper removes their trade-name proposals, open or accepted, and the
// name an accepted proposal gave the entry stays. The erasure runs through the app path: request, due, erase. The checks
// read through the ports of catalog (the proposals of the keeper, the search), never through SQL on catalog tables.
const [author, operator, reviewer] = [randomUUID(), randomUUID(), randomUUID()];
/** Letters only: a species name holds no digit. */
const letters = (s: string) => s.replace(/[0-9]/g, (d) => "ghijklmnop"[Number(d)] ?? "q");
const run = letters(randomUUID().slice(0, 8));
let n = 0;
const tag = () => `${run}${letters(String(++n))}`;

let owner: Pool;
let admin: Pool;
let store: CorrectionPostgres;

beforeAll(async () => {
  owner = openOwnerPool();
  admin = openFixturePool();
  await migrate(owner);
  store = new CorrectionPostgres(owner);
  for (const id of [author, operator, reviewer])
    await admin.query("insert into account (id) values ($1)", [id]);
  await assignRole(owner, operator, "operator");
  await assignRole(owner, reviewer, "reviewer");
});

afterAll(async () => {
  await deleteAccountsWithCatalog([author, operator, reviewer]);
  await admin.end();
  await owner.end();
});

/** An approved cultivar of the author, as the seeds and the review write it. */
async function cultivar(): Promise<string> {
  const latin = `Genus ${tag()} 'Loeschen'`;
  const values = { ...speciesValues(latin), epithet: null, cultivar: "Loeschen" };
  const r = await new SpeciesPostgres(owner).create(author, values, [
    { field: "latin", display: latin, norm: normalize(latin) },
  ]);
  if (r.kind !== "fresh") throw new Error("duplicate cultivar");
  await decideCase(owner, {
    decider: operator,
    viewer: operator,
    speciesId: r.value.id,
    status: "reviewed",
    reason: null,
  });
  return r.value.id;
}

const propose = (user: string, species: string, value: string) =>
  store.create(user, {
    speciesId: species,
    field: "tradeName",
    proposedValue: value,
    norm: normalize(value),
    reason: "Gärtnerei-Etikett",
    source: null,
  });

/** The hit the catalog search shows for the entry and the name (US-VAR-01); `undefined` if the entry is not found. */
const tradeHit = async (species: string, name: string) =>
  (await new SpeciesPostgres(owner).search(author, normalize(name))).species.find(
    (s) => s.id === species,
  )?.hit;

describe("US-VAR-01 erasing a keeper removes their trade-name proposals (FR-BES-21, P-05)", () => {
  it("US-VAR-01 erasing the keeper removes their open and accepted trade-name proposals; the accepted name stays on the entry", async () => {
    const erased = randomUUID();
    await admin.query("insert into account (id) values ($1)", [erased]);
    const cult = await cultivar();
    const name = `Fol ${tag()}`;
    await propose(erased, cult, `Fol ${tag()}`);
    const accepted = await propose(erased, cult, name);
    expect(await store.accept(reviewer, idOf(accepted))).toMatchObject({ version: null });
    expect(await store.listMine(erased)).toHaveLength(2);
    const hit = await tradeHit(cult, name);
    expect(hit).toEqual({ field: "trade", display: name });
    const deletions = new AccountDeletionPostgres(owner);
    await deletions.request(erased, new Date(Date.now() + 7 * 86_400_000));
    await makeErasureDue(admin, erased);
    expect(await deletions.erase(erased, new Date())).toEqual({ subject: null });
    expect(await store.listMine(erased)).toEqual([]);
    expect(await tradeHit(cult, name)).toEqual(hit);
  });
});
