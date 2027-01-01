import { randomUUID } from "node:crypto";
import { normalize } from "@pflanzendex/core";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decideCase, speciesValues } from "../../catalog/corrections/decision-fixtures.ts";
import { CorrectionPostgres, SpeciesPostgres } from "../../catalog/index.ts";
import { assignRole, deleteAccountsWithCatalog } from "../../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool } from "../../kernel/index.ts";
import { AccountDataPostgres } from "./data-export.ts";

// US-VAR-01 (issue 3440), FR-BES-21, P-05: the data export of a keeper carries the trade-name proposal with its folded
// name and its decision, but no decider and no reviewer id. The cultivar is built through the running app's fixtures (a
// proposal by the keeper, an approval by an operator); the reviewer accepts the proposal through the correction store.
const [keeper, operator, reviewer] = [randomUUID(), randomUUID(), randomUUID()];
/** Letters only: a species name holds no digit. */
const letters = (s: string) => s.replace(/[0-9]/g, (d) => "ghijklmnop"[Number(d)] ?? "q");
const run = letters(randomUUID().slice(0, 8));

let pool: Pool;
let admin: Pool;

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  for (const id of [keeper, operator, reviewer])
    await admin.query("insert into account (id) values ($1)", [id]);
  await assignRole(pool, operator, "operator");
  await assignRole(pool, reviewer, "reviewer");
});

afterAll(async () => {
  await deleteAccountsWithCatalog([keeper, operator, reviewer]);
  await admin.end();
  await pool.end();
});

/** An approved cultivar of the keeper, as the seeds and the review write it. */
async function approvedCultivar(): Promise<string> {
  const latin = `Genus ${run} 'Albo'`;
  const values = { ...speciesValues(latin), epithet: null, cultivar: "Albo" };
  const r = await new SpeciesPostgres(pool).create(keeper, values, [
    { field: "latin", display: latin, norm: normalize(latin) },
  ]);
  if (r.kind !== "fresh") throw new Error("duplicate cultivar");
  await decideCase(pool, {
    decider: operator,
    viewer: operator,
    speciesId: r.value.id,
    status: "reviewed",
    reason: null,
  });
  return r.value.id;
}

describe("US-VAR-01 the data export of a keeper's trade-name proposal (FR-BES-21, P-05)", () => {
  it("US-VAR-01 the export has the accepted proposal with its folded name and no decider, and no reviewer id appears", async () => {
    const speciesId = await approvedCultivar();
    const value = `Fol ${run}`;
    const corrections = new CorrectionPostgres(pool);
    const created = await corrections.create(keeper, {
      speciesId,
      field: "tradeName",
      proposedValue: value,
      norm: normalize(value),
      reason: "Gärtnerei-Etikett",
      source: null,
    });
    if ("duplicate" in created) throw new Error("duplicate proposal");
    expect(await corrections.accept(reviewer, created.id)).toMatchObject({ version: null });

    const snapshot = await new AccountDataPostgres(pool).read(keeper);
    const mine = (snapshot?.tables["catalog_correction"] ?? []).find((z) => z["id"] === created.id);
    expect(mine).toMatchObject({
      field: "trade_name",
      status: "accepted",
      norm: normalize(value),
    });
    expect(mine).not.toHaveProperty("decided_by");
    expect(JSON.stringify(snapshot)).not.toContain(reviewer);
  });
});
