import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openOwnerPool, withAccount } from "../kernel/index.ts";
import { assignRole, createFixtureSpecimenOf, deleteAccountsWithCatalog } from "../fixtures.ts";
import { countRowsOfSpecies } from "../review-fixtures.ts";
import { ReviewPostgres, SpeciesPostgres } from "./index.ts";
import type { SpeciesValues } from "./species/species.ts";

// US-BES-10, owner decision Q-166 (issue 2083): a rejected proposal goes back to its creator's review queue in place.
// Against a real PostgreSQL, with the owner of the suite that bypasses no row security (the production shape).
let pool: Pool;
let species: SpeciesPostgres;
let review: ReviewPostgres;
const keeper = randomUUID();
const foreign = randomUUID();
const reviewer = randomUUID();
const all = [keeper, foreign, reviewer];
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
const names = (latin: string) => [{ field: "latin" as const, display: latin, norm: latin }];

/** A keeper's proposal under the Latin name `latin`; returns the species id and the review case id. */
async function proposal(latin: string) {
  const r = await species.create(keeper, values(latin), names(latin));
  if (r.kind !== "fresh") throw new Error(`duplicate: ${latin}`);
  const cases = await withAccount(pool, reviewer, (c) =>
    c.query<{ id: string }>("select id from review_case where object_id = $1", [r.value.id]),
  );
  return { speciesId: r.value.id, caseId: cases.rows[0]?.id ?? "" };
}

/** A proposal the reviewer rejects with `reason`. */
async function rejected(latin: string, reason = "Quelle fehlt") {
  const p = await proposal(latin);
  await review.decide(reviewer, p.caseId, "rejected", reason);
  return p;
}

beforeAll(async () => {
  pool = openOwnerPool();
  await migrate(pool);
  species = new SpeciesPostgres(pool);
  review = new ReviewPostgres(pool);
  for (const id of all)
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  await assignRole(pool, reviewer, "reviewer");
});

afterAll(async () => {
  await deleteAccountsWithCatalog(all);
  await pool.end();
});

describe("US-BES-10 repropose a rejected proposal, against the database (Q-166)", () => {
  it("US-BES-10 · Q-166 the creator reproposes a rejected proposal in place: the species keeps its id, the case is open again, the new values are stored", async () => {
    const p = await rejected(`Repro ${run} first`);
    const r = await species.repropose(
      keeper,
      p.speciesId,
      values(`Repro ${run} second`),
      names(`Repro ${run} second`),
    );
    expect(r).toMatchObject({
      kind: "fresh",
      value: { id: p.speciesId, latinName: `Repro ${run} second`, reviewStatus: "proposal" },
    });
    expect((await review.find(keeper, p.caseId))?.status).toBe("proposal");
    const latin = await withAccount(pool, keeper, (c) =>
      c.query<{ display: string }>(
        "select display from species_name where species_id = $1 and field = 'latin'",
        [p.speciesId],
      ),
    );
    expect(latin.rows.map((x) => x.display)).toEqual([`Repro ${run} second`]);
  });

  it("US-BES-10 · Q-166 the rejected values and the reason stay as history: the creator and the reviewer read them, a foreign account reads nothing, the decider is not read", async () => {
    const p = await rejected(`Repro ${run} history`);
    await species.repropose(
      keeper,
      p.speciesId,
      values(`Repro ${run} again`),
      names(`Repro ${run} again`),
    );
    expect(await review.reproposals(keeper, [p.caseId])).toEqual([
      expect.objectContaining({
        caseId: p.caseId,
        reason: "Quelle fehlt",
        previous: expect.objectContaining({ latinName: `Repro ${run} history` }),
      }),
    ]);
    expect(await review.reproposals(reviewer, [p.caseId])).toHaveLength(1);
    expect(await review.reproposals(foreign, [p.caseId])).toEqual([]);
    await expect(
      withAccount(pool, keeper, (c) => c.query("select decided_by from review_decision")),
    ).rejects.toThrow(/permission denied/);
  });

  it("US-BES-10 · Q-166 the history keeps the synonyms the rejection saw", async () => {
    const latin = `Repro ${run} synonym`;
    const syn = { field: "synonym" as const, display: `Syn ${run}`, norm: `syn ${run}` };
    const created = await species.create(keeper, { ...values(latin), synonyms: [syn.display] }, [
      ...names(latin),
      syn,
    ]);
    if (created.kind !== "fresh") throw new Error(`duplicate: ${latin}`);
    const cases = await withAccount(pool, reviewer, (c) =>
      c.query<{ id: string }>("select id from review_case where object_id = $1", [
        created.value.id,
      ]),
    );
    const caseId = cases.rows[0]?.id ?? "";
    await review.decide(reviewer, caseId, "rejected", "Quelle fehlt");
    await species.repropose(
      keeper,
      created.value.id,
      values(`Repro ${run} synonym two`),
      names(`Repro ${run} synonym two`),
    );
    expect(await review.reproposals(keeper, [caseId])).toEqual([
      expect.objectContaining({
        caseId,
        previous: expect.objectContaining({ synonyms: [syn.display] }),
      }),
    ]);
  });

  it("US-BES-10 · Q-166 an open proposal or an approved species cannot be reproposed: the database refuses, nothing changes", async () => {
    const open = await proposal(`Repro ${run} open`);
    expect(
      await species.repropose(
        keeper,
        open.speciesId,
        values(`Repro ${run} open`),
        names(`Repro ${run} open`),
      ),
    ).toBe("not_rejected");
    const approved = await proposal(`Repro ${run} approved`);
    await review.decide(reviewer, approved.caseId, "reviewed", null);
    expect(
      await species.repropose(
        keeper,
        approved.speciesId,
        values(`Repro ${run} approved`),
        names(`Repro ${run} approved`),
      ),
    ).toBe("not_rejected");
    expect((await review.find(keeper, approved.caseId))?.status).toBe("reviewed");
  });

  it("US-BES-10 · Q-166 another account cannot repropose a rejected proposal: the database answers not_found, nothing changes", async () => {
    const p = await rejected(`Repro ${run} foreign`);
    expect(
      await species.repropose(
        foreign,
        p.speciesId,
        values(`Repro ${run} x`),
        names(`Repro ${run} x`),
      ),
    ).toBe("not_found");
    expect((await review.find(keeper, p.caseId))?.status).toBe("rejected");
  });

  it("US-BES-10 · Q-166 a reviewer cannot repropose a keeper's rejection: the database answers not_yours, nothing changes", async () => {
    const p = await rejected(`Repro ${run} reviewer`);
    expect(
      await species.repropose(
        reviewer,
        p.speciesId,
        values(`Repro ${run} y`),
        names(`Repro ${run} y`),
      ),
    ).toBe("not_yours");
    expect((await review.find(keeper, p.caseId))?.status).toBe("rejected");
  });

  it("US-BES-10 · Q-166 the application role cannot move a rejected case back to the queue with an update: the guard refuses", async () => {
    const p = await rejected(`Repro ${run} guard`);
    await expect(
      withAccount(pool, keeper, (c) =>
        c.query("update review_case set status = 'proposal' where id = $1", [p.caseId]),
      ),
    ).rejects.toThrow(/Only operators or reviewers/);
    expect((await review.find(keeper, p.caseId))?.status).toBe("rejected");
  });

  it("US-BES-10 · Q-166 the references stay: the creator's specimen still points at the same species after the repropose", async () => {
    const p = await rejected(`Repro ${run} pot`);
    await createFixtureSpecimenOf(pool, keeper, p.speciesId, `Repro ${run} pot`);
    await species.repropose(
      keeper,
      p.speciesId,
      values(`Repro ${run} potted`),
      names(`Repro ${run} potted`),
    );
    const counts = await withAccount(pool, keeper, (c) => countRowsOfSpecies(c, p.speciesId));
    expect(counts.specimens).toBe(1);
  });

  it("US-BES-10 · Q-166 a name that another visible species has refuses the repropose as a duplicate: nothing changes", async () => {
    const other = await proposal(`Repro ${run} taken`);
    const p = await rejected(`Repro ${run} wanted`);
    expect(
      await species.repropose(
        keeper,
        p.speciesId,
        values(`Repro ${run} taken`),
        names(`Repro ${run} taken`),
      ),
    ).toMatchObject({ kind: "duplicate", value: { id: other.speciesId } });
    expect((await review.find(keeper, p.caseId))?.status).toBe("rejected");
  });

  it("US-BES-10 · Q-166 a reproposed case leaves Entschieden: the decided list shows it while rejected and not after the repropose", async () => {
    const p = await rejected(`Repro ${run} decided`);
    expect((await review.listDecided(keeper, 500)).map((x) => x.id)).toContain(p.caseId);
    await species.repropose(
      keeper,
      p.speciesId,
      values(`Repro ${run} queued`),
      names(`Repro ${run} queued`),
    );
    expect((await review.listDecided(keeper, 500)).map((x) => x.id)).not.toContain(p.caseId);
  });

  it("US-BES-10 · Q-166 a second rejection and repropose adds a second history row: the history keeps every round, oldest first", async () => {
    const p = await rejected(`Repro ${run} round one`, "Erste Quelle fehlt");
    await species.repropose(
      keeper,
      p.speciesId,
      values(`Repro ${run} round two`),
      names(`Repro ${run} round two`),
    );
    await review.decide(reviewer, p.caseId, "rejected", "Zweite Quelle fehlt");
    await species.repropose(
      keeper,
      p.speciesId,
      values(`Repro ${run} round three`),
      names(`Repro ${run} round three`),
    );
    const history = await review.reproposals(keeper, [p.caseId]);
    expect(history.map((h) => [h.reason, h.previous.latinName])).toEqual([
      ["Erste Quelle fehlt", `Repro ${run} round one`],
      ["Zweite Quelle fehlt", `Repro ${run} round two`],
    ]);
  });

  it("US-BES-10 · Q-166 the repropose function clears app.repropose on its way out: the setting reads null after ok and after a refusal", async () => {
    const p = await rejected(`Repro ${run} setting`, "Quelle fehlt");
    const payload = JSON.stringify(names(`Repro ${run} setting`));
    const setting = "select nullif(current_setting('app.repropose', true), '') as value";
    const read = await withAccount(pool, keeper, async (c) => {
      const call = () =>
        c.query<{ outcome: string }>(
          "select catalog_repropose($1, '{}'::jsonb, $2::jsonb) as outcome",
          [p.speciesId, payload],
        );
      const first = (await call()).rows[0]?.outcome;
      const afterOk = (await c.query<{ value: string | null }>(setting)).rows[0]?.value;
      const second = (await call()).rows[0]?.outcome;
      const afterRefusal = (await c.query<{ value: string | null }>(setting)).rows[0]?.value;
      return { first, afterOk, second, afterRefusal };
    });
    expect(read).toEqual({
      first: "ok",
      afterOk: null,
      second: "not_rejected",
      afterRefusal: null,
    });
  });
});
