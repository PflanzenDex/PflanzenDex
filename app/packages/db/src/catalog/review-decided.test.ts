import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openOwnerPool, withAccount } from "../kernel/index.ts";
import { assignRole, deleteAccountsWithCatalog } from "../fixtures.ts";
import { ReviewPostgres, SpeciesPostgres } from "./index.ts";
import type { SpeciesValues } from "./species/species.ts";

// US-BES-10 "Entschieden" (owner decision Q-160, issue 2061): the decided species cases, read against a real PostgreSQL.
// Newest decision first comes from `reviewed_at`, which the guard trigger sets on each decision (the date of the row).
let pool: Pool;
let store: ReviewPostgres;
const [keeper, stranger, operator, reviewer] = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
const all = [keeper, stranger, operator, reviewer];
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

/** A keeper's proposal under the Latin name `latin`; returns the species id and its review case id. */
async function proposal(latin: string) {
  const r = await new SpeciesPostgres(pool).create(keeper, values(latin), [
    { field: "latin", display: latin, norm: latin },
  ]);
  if (r.kind !== "fresh") throw new Error(`duplicate: ${latin}`);
  const cases = await withAccount(pool, operator, (c) =>
    c.query<{ id: string }>("select id from review_case where object_id = $1", [r.value.id]),
  );
  return { speciesId: r.value.id, caseId: cases.rows[0]?.id ?? "" };
}

beforeAll(async () => {
  pool = openOwnerPool();
  await migrate(pool);
  store = new ReviewPostgres(pool);
  for (const id of all)
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  await assignRole(pool, operator, "operator");
  await assignRole(pool, reviewer, "reviewer");
});

afterAll(async () => {
  await deleteAccountsWithCatalog(all);
  await pool.end();
});

describe("US-BES-10 Entschieden (database)", () => {
  it("the reviewer sees the decided cases newest decision first, with reason and date, and only those fields", async () => {
    const first = await proposal(`Entschieden ${run} erste`);
    await store.decide(operator, first.caseId, "reviewed", null);
    const second = await proposal(`Entschieden ${run} zweite`);
    await store.decide(operator, second.caseId, "rejected", "Quelle fehlt");
    const third = await proposal(`Entschieden ${run} dritte`);
    await store.decide(operator, third.caseId, "reviewed", null);

    const rows = await store.listDecided(reviewer, 500);
    const ours = rows.filter((r) => [first, second, third].some((p) => p.caseId === r.id));
    expect(ours.map((r) => r.id)).toEqual([third.caseId, second.caseId, first.caseId]);
    // An approved species is public, so its name shows. A keeper's rejected species is hidden from reviewers by its row
    // rule; its Latin name is kept on the case at the decision (US-BES-10, Q-160, migration 0010), so it still shows.
    expect(ours.find((r) => r.id === first.caseId)?.latinName).toBe(`Entschieden ${run} erste`);
    const rejected = ours.find((r) => r.id === second.caseId);
    expect(rejected).toMatchObject({
      status: "rejected",
      reason: "Quelle fehlt",
      latinName: `Entschieden ${run} zweite`,
    });
    expect(rejected?.decidedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(Object.keys(rejected ?? {}).sort()).toEqual([
      "decidedAt",
      "id",
      "latinName",
      "mergedIntoLatinName",
      "reason",
      "status",
    ]);
  });

  it("a keeper without a role does not see the decided cases of other accounts (P-04, P-05)", async () => {
    const p = await proposal(`Entschieden ${run} fremd`);
    await store.decide(operator, p.caseId, "rejected", "Doppelt");
    const rows = await store.listDecided(stranger, 500);
    expect(rows.some((r) => r.id === p.caseId)).toBe(false);
  });

  it("US-BES-10 Q-160 a merged case shows its own Latin name (kept on the case) and the one of the species it was folded into", async () => {
    const target = await proposal(`Entschieden ${run} ziel`);
    await store.decide(operator, target.caseId, "reviewed", null);
    const merged = await proposal(`Entschieden ${run} gefaltet`);
    const outcome = await store.merge(operator, merged.caseId, target.speciesId);
    expect(outcome).not.toBeNull();
    const row = (await store.listDecided(reviewer, 500)).find((r) => r.id === merged.caseId);
    expect(row).toMatchObject({
      status: "merged",
      latinName: `Entschieden ${run} gefaltet`,
      mergedIntoLatinName: `Entschieden ${run} ziel`,
    });
  });

  it("US-BES-10 Q-160 P-05 the creator cannot write the Latin name kept on its own case", async () => {
    const p = await proposal(`Entschieden ${run} gefälscht`);
    await expect(
      withAccount(pool, keeper, (c) =>
        c.query("update review_case set latin_name = $2 where id = $1", [p.caseId, "Falsch"]),
      ),
    ).rejects.toThrow(/Only operators or reviewers/);
  });
});
