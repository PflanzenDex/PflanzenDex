import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ReviewPostgres, SpeciesPostgres } from "../../catalog/index.ts";
import { assignRole, deleteAccountsWithCatalog } from "../../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool } from "../../kernel/index.ts";
import { AccountDataPostgres } from "./data-export.ts";

// US-ACC-04 US-BES-10 (issue 2914): the data export of the creator of a review case carries no decider. The decider
// sits in `review_case.reviewer_id`, which the export reads as the owner; the export drops it through SECRET_COLUMNS
// (privacy/export/tables.ts), and the row itself stays with its creator (P-05). The case is built through the operations
// (a proposal by the keeper, a rejection by a reviewer); the module `privacy` may depend on `catalog`.
type SpeciesValues = Parameters<SpeciesPostgres["create"]>[1];

let pool: Pool;
let admin: Pool;
let review: ReviewPostgres;
let species: SpeciesPostgres;
const [keeper, reviewer] = [randomUUID(), randomUUID()];
const run = randomUUID().slice(0, 8);

const values = (latinName: string): SpeciesValues => ({
  latinName,
  genus: latinName.split(" ")[0] ?? latinName,
  epithet: null,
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
  etiolationSigns: "Triebe werden lang und dünn.",
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: "Kompakter Wuchs.",
  botanicalStory: null,
  source: null,
});

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  review = new ReviewPostgres(pool);
  species = new SpeciesPostgres(pool);
  for (const id of [keeper, reviewer])
    await admin.query("insert into account (id) values ($1)", [id]);
  await assignRole(pool, reviewer, "reviewer");
});

afterAll(async () => {
  await deleteAccountsWithCatalog([keeper, reviewer]);
  await admin.end();
  await pool.end();
});

describe("US-ACC-04 US-BES-10 the data export of the creator of a review case", () => {
  it("US-ACC-04 US-BES-10 the export of a rejected case has the case row but no decider, and the reviewer's id appears nowhere (P-05)", async () => {
    const latin = `Export ${run}`;
    const r = await species.create(keeper, values(latin), [
      { field: "latin" as const, display: latin, norm: latin },
    ]);
    if (r.kind !== "fresh") throw new Error(`duplicate: ${latin}`);
    const open = await review.listForReview(reviewer);
    const caseId = open.find((c) => c.objectId === r.value.id)?.id ?? "";
    expect(caseId).not.toBe("");
    await review.decide(reviewer, caseId, "rejected", "Quelle fehlt");

    const snapshot = await new AccountDataPostgres(pool).read(keeper);
    const mine = (snapshot?.tables["review_case"] ?? []).find((z) => z["id"] === caseId);
    expect(mine).toBeDefined();
    expect(mine).not.toHaveProperty("reviewer_id");
    expect(mine?.["reviewed_by"] ?? null).toBeNull();
    expect(JSON.stringify(snapshot?.tables["review_case"] ?? [])).not.toContain(reviewer);
  });
});
