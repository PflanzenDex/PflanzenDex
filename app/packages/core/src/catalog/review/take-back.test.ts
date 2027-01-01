import { beforeEach, describe, expect, it, vi } from "vitest";
import { isApprovedSpecies } from "../types";
import { linkRow } from "../species/test-helpers.link";
import { FULL, ReviewWorld } from "../test-helpers";
import { catalogReview } from "./review";
import { catalogTakeBack } from "./take-back";

let world: ReviewWorld;

beforeEach(() => {
  world = new ReviewWorld();
});

/** A keeper's species, approved by the operator through the real approval (US-BES-10). */
async function approvedSpecies() {
  const p = await world.proposeSpecies("keeper");
  const r = await world.call(catalogReview(world.reviews, world.species), "operator", {
    id: p.caseId,
    status: "reviewed",
  });
  if (!r.ok) throw new Error(`approval failed: ${r.error.code}`);
  return p;
}

const takeBack = (userId: string | null, input: unknown) =>
  world.call(catalogTakeBack(world.reviews), userId, input);

const statusOf = (caseId: string) => world.reviews.rows.find((z) => z.id === caseId)?.status;

describe("US-BES-10 take back an approval (Q-165)", () => {
  it("the operator takes an approval back: the species is a proposal again with the reason", async () => {
    const p = await approvedSpecies();
    const r = await takeBack("operator", { id: p.caseId, reason: "Lichtbedarf nicht geprüft" });
    expect(r.ok && r.value).toMatchObject({
      id: p.caseId,
      status: "proposal",
      reason: "Lichtbedarf nicht geprüft",
    });
  });

  it("the decision log keeps the reason, the account and the date", async () => {
    const p = await approvedSpecies();
    await takeBack("operator", { id: p.caseId, reason: "Quelle fehlt" });
    expect(world.reviews.decisions).toEqual([
      expect.objectContaining({
        caseId: p.caseId,
        decision: "approval_taken_back",
        reason: "Quelle fehlt",
        accountId: "operator",
      }),
    ]);
    expect(world.reviews.decisions[0]?.decidedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("the taken-back species is no approval any more and the creator reads the reason", async () => {
    const p = await approvedSpecies();
    await takeBack("operator", { id: p.caseId, reason: "Quelle fehlt" });
    const seen = await world.reviews.find("keeper", p.caseId);
    expect(seen?.reason).toBe("Quelle fehlt");
    expect(isApprovedSpecies({ reviewStatus: seen?.status ?? null })).toBe(false);
  });

  it("the taken-back species is back in the review list", async () => {
    const p = await approvedSpecies();
    await takeBack("operator", { id: p.caseId, reason: "Quelle fehlt" });
    const list = await world.reviews.listForReview("operator");
    expect(list.map((z) => z.id)).toContain(p.caseId);
  });

  it("a curated species of an operator batch can be taken back as well", async () => {
    const p = await approvedSpecies();
    const i = world.reviews.rows.findIndex((z) => z.id === p.caseId);
    const row = world.reviews.rows[i];
    if (!row) throw new Error(`case ${p.caseId} missing`);
    world.reviews.rows[i] = { ...row, status: "curated" };
    const r = await takeBack("operator", { id: p.caseId, reason: "Batch korrigieren" });
    expect(r.ok && r.value.status).toBe("proposal");
  });

  it.each(["keeper", "reviewer"])("%s cannot take an approval back: access.denied", async (who) => {
    const p = await approvedSpecies();
    const r = await takeBack(who, { id: p.caseId, reason: "Quelle fehlt" });
    expect(!r.ok && r.error.code).toBe("access.denied");
    expect(statusOf(p.caseId)).toBe("reviewed");
    expect(world.reviews.decisions).toHaveLength(0);
  });

  it.each([undefined, "   "])(
    "the reason is required (%j): review.reason_missing, nothing changes",
    async (reason) => {
      const p = await approvedSpecies();
      const r = await takeBack("operator", { id: p.caseId, reason });
      expect(!r.ok && r.error.code).toBe("review.reason_missing");
      expect(statusOf(p.caseId)).toBe("reviewed");
      expect(world.reviews.decisions).toHaveLength(0);
    },
  );

  it("only an approved species can be taken back: review.status_invalid for a proposal and a rejection", async () => {
    const open = await world.proposeSpecies("keeper");
    const openTry = await takeBack("operator", { id: open.caseId, reason: "Quelle fehlt" });
    expect(!openTry.ok && openTry.error.code).toBe("review.status_invalid");

    const rejected = await world.proposeSpecies("other");
    await world.call(catalogReview(world.reviews, world.species), "operator", {
      id: rejected.caseId,
      status: "rejected",
      reason: "Doppelt",
    });
    const rejectedTry = await takeBack("operator", { id: rejected.caseId, reason: "Quelle fehlt" });
    expect(!rejectedTry.ok && rejectedTry.error.code).toBe("review.status_invalid");
    expect(world.reviews.decisions).toHaveLength(0);
  });

  it("an unknown case: review.not_found", async () => {
    const r = await takeBack("operator", {
      id: "00000000-0000-4000-8000-999999999999",
      reason: "Quelle fehlt",
    });
    expect(!r.ok && r.error.code).toBe("review.not_found");
  });

  it("another keeper uses the species: review.approval_in_use with the count, nothing changes", async () => {
    const p = await approvedSpecies();
    world.reviews.usage[p.speciesId] = { specimens: 3, careProfiles: 0 };
    const r = await takeBack("operator", { id: p.caseId, reason: "Quelle fehlt" });
    expect(!r.ok && r.error.code).toBe("review.approval_in_use");
    expect(!r.ok && r.error.data).toEqual({ specimens: 3, careProfiles: 0 });
    expect(statusOf(p.caseId)).toBe("reviewed");
    expect(world.reviews.decisions).toHaveLength(0);
  });

  it("a care profile of another keeper alone blocks the take-back as well", async () => {
    const p = await approvedSpecies();
    world.reviews.usage[p.speciesId] = { specimens: 0, careProfiles: 1 };
    const r = await takeBack("operator", { id: p.caseId, reason: "Quelle fehlt" });
    expect(!r.ok && r.error.code).toBe("review.approval_in_use");
    expect(statusOf(p.caseId)).toBe("reviewed");
  });

  it("a host that cannot count the references refuses with review.take_back_unavailable, nothing changes (#907)", async () => {
    const p = await approvedSpecies();
    world.reviews.takeBack = async () => "unavailable";
    const r = await takeBack("operator", { id: p.caseId, reason: "Quelle fehlt" });
    expect(!r.ok && r.error.code).toBe("review.take_back_unavailable");
    expect(statusOf(p.caseId)).toBe("reviewed");
    expect(world.reviews.decisions).toHaveLength(0);
  });
});

describe("US-BES-10 take back an approval, creator gone (M3, #907)", () => {
  it("a case whose creator is gone is refused with review.creator_missing, nothing changes", async () => {
    const p = await approvedSpecies();
    vi.spyOn(world.reviews, "takeBack").mockResolvedValueOnce("creator_missing");
    const r = await takeBack("operator", { id: p.caseId, reason: "Quelle fehlt" });
    expect(!r.ok && r.error.code).toBe("review.creator_missing");
    expect(statusOf(p.caseId)).toBe("reviewed");
  });
});

describe("US-VAR-03 take back the approval of a species with linked cultivar entries", () => {
  it("is refused with their number; nothing changes", async () => {
    const species = await world.approvedSpecies({ ...FULL, synonyms: [] });
    for (const name of ["Albo", "Mint"]) {
      const cultivar = await world.approvedSpecies({
        ...FULL,
        latinName: `${FULL.latinName} '${name}'`,
        synonyms: [],
      });
      linkRow(world.species.rows, cultivar.speciesId, species.speciesId);
    }
    const r = await takeBack("operator", { id: species.caseId, reason: "Quelle fehlt" });
    expect(!r.ok && r.error.code).toBe("review.approval_linked");
    expect(!r.ok && r.error.data).toEqual({ cultivars: 2 });
    expect(statusOf(species.caseId)).toBe("reviewed");
    expect(world.reviews.decisions).toHaveLength(0);
  });
});
