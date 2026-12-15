import { beforeEach, describe, expect, it } from "vitest";
import { catalogReview } from "../../review/review";
import { FULL, ReviewWorld } from "../../test-helpers";
import { speciesLoad } from "../index";
import { speciesRepropose } from "./repropose";

const REASON = "Die Quelle passt nicht zur Art.";
const UNKNOWN = "11111111-1111-4111-8111-111111111111";

let w: ReviewWorld;

beforeEach(() => {
  w = new ReviewWorld();
});

/** Rejects a proposal as a reviewer does: the review case and the species row both take the rejected status. */
async function reject(p: { speciesId: string; caseId: string }) {
  const r = await w.call(catalogReview(w.reviews, w.species), "reviewer", {
    id: p.caseId,
    status: "rejected",
    reason: REASON,
  });
  if (!r.ok) throw new Error(r.error.code);
  const i = w.species.rows.findIndex((z) => z.id === p.speciesId);
  const row = w.species.rows[i];
  if (row) w.species.rows[i] = { ...row, reviewStatus: "rejected", reviewReason: REASON };
}

const repropose = (userId: string, input: Record<string, unknown>) =>
  w.call(speciesRepropose(w.species), userId, input);

describe("US-BES-10 repropose a rejected proposal (Q-166)", () => {
  it("US-BES-10 puts the rejected proposal back into the queue in place: same id, new values, proposal status", async () => {
    const p = await w.proposeSpecies("keeper");
    await reject(p);
    const r = await repropose("keeper", {
      ...FULL,
      id: p.speciesId,
      germanName: "Bogenhanf neu",
    });
    expect(r.ok && r.value).toMatchObject({
      id: p.speciesId,
      germanName: "Bogenhanf neu",
      reviewStatus: "proposal",
      own: true,
    });
    expect(w.species.rows.filter((z) => z.id === p.speciesId)).toHaveLength(1);
  });

  it("US-BES-10 refuses to repropose an open proposal (review.not_rejected) and changes nothing", async () => {
    const p = await w.proposeSpecies("keeper");
    const r = await repropose("keeper", { ...FULL, id: p.speciesId, germanName: "Anders" });
    expect(!r.ok && r.error.code).toBe("review.not_rejected");
    expect(w.species.rows.find((z) => z.id === p.speciesId)?.germanName).toBe("Bogenhanf");
  });

  it("US-BES-10 refuses an approved species of another keeper (review.not_yours), and an unknown id (species.not_found)", async () => {
    const approved = await w.approvedSpecies(FULL);
    const other = await repropose("keeper", { ...FULL, id: approved.speciesId });
    expect(!other.ok && other.error.code).toBe("review.not_yours");
    const unknown = await repropose("keeper", { ...FULL, id: UNKNOWN });
    expect(!unknown.ok && unknown.error.code).toBe("species.not_found");
  });

  it("US-BES-10 a reviewer cannot repropose a foreign rejected proposal: it looks like a missing species (P-04)", async () => {
    const p = await w.proposeSpecies("keeper");
    await reject(p);
    const r = await repropose("reviewer", { ...FULL, id: p.speciesId });
    expect(!r.ok && r.error.code).toBe("species.not_found");
    expect(w.species.rows.find((z) => z.id === p.speciesId)?.reviewStatus).toBe("rejected");
  });

  it("US-BES-10 refuses a repropose that duplicates another visible species and names it (FR-BES-03)", async () => {
    const p = await w.proposeSpecies("keeper");
    await reject(p);
    const other = await w.approvedSpecies({
      ...FULL,
      latinName: "Sansevieria cylindrica",
      synonyms: [],
    });
    const r = await repropose("keeper", {
      ...FULL,
      id: p.speciesId,
      latinName: "Sansevieria cylindrica",
      synonyms: [],
    });
    expect(!r.ok && r.error.code).toBe("species.duplicate");
    expect(!r.ok && r.error.data).toMatchObject({ existing: { id: other.speciesId } });
    expect(w.species.rows.find((z) => z.id === p.speciesId)?.reviewStatus).toBe("rejected");
  });

  it("US-BES-10 refuses invalid values and writes nothing (P-03)", async () => {
    const p = await w.proposeSpecies("keeper");
    await reject(p);
    const r = await repropose("keeper", { ...FULL, id: p.speciesId, latinName: "" });
    expect(r.ok).toBe(false);
    expect(w.species.rows.find((z) => z.id === p.speciesId)?.reviewStatus).toBe("rejected");
  });

  it("US-BES-10 the species read offers propose-again only to the creator of a rejected proposal", async () => {
    const p = await w.proposeSpecies("keeper");
    expect((await speciesLoad(w.species, "keeper", p.speciesId))?.reproposeAvailable).toBe(false);
    await reject(p);
    expect((await speciesLoad(w.species, "keeper", p.speciesId))?.reproposeAvailable).toBe(true);
    expect(await speciesLoad(w.species, "ben", p.speciesId)).toBeNull();
    const approved = await w.approvedSpecies(FULL);
    const read = await speciesLoad(w.species, "keeper", approved.speciesId);
    expect(read?.reproposeAvailable).toBe(false);
  });
});
