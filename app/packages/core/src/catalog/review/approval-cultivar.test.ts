import { beforeEach, describe, expect, it } from "vitest";
import { catalogReview } from "./review";
import { FULL, ReviewWorld } from "../test-helpers";

let world: ReviewWorld;

beforeEach(() => {
  world = new ReviewWorld();
});

const values = (latinName: string, synonyms: readonly string[] = []) => ({
  ...FULL,
  latinName,
  germanName: null,
  synonyms,
});

const decide = (caseId: string, status = "reviewed", reason?: string) =>
  world.call(catalogReview(world.reviews, world.species), "reviewer", {
    id: caseId,
    status,
    ...(reason ? { reason } : {}),
  });

const rowOf = (speciesId: string) => world.species.rows.find((r) => r.id === speciesId);

describe("US-VAR-01 approving a proposed cultivar links it to exactly one approved species", () => {
  it("links the species of the same genus and epithet", async () => {
    const species = await world.approvedSpecies(values("Monstera deliciosa"));
    const cultivar = await world.proposeSpecies(
      "keeper",
      values("Monstera deliciosa 'Thai Constellation'", ["Monstera Thai"]),
    );
    const r = await decide(cultivar.caseId);
    expect(r.ok && r.value.status).toBe("reviewed");
    expect(rowOf(cultivar.speciesId)?.parentSpecies).toEqual({
      id: species.speciesId,
      latinName: "Monstera deliciosa",
    });
  });

  it("links a species that carries the cultivar's name words as a synonym", async () => {
    const species = await world.approvedSpecies(values("Epipremnum aureum", ["Scindapsus aureus"]));
    const cultivar = await world.proposeSpecies(
      "keeper",
      values("Scindapsus aureus 'Marble Queen'"),
    );
    await decide(cultivar.caseId);
    expect(rowOf(cultivar.speciesId)?.parentSpecies?.id).toBe(species.speciesId);
  });

  it("links a cultivar without epithet to the entry of its genus", async () => {
    const genus = await world.approvedSpecies(values("Echeveria"));
    const cultivar = await world.proposeSpecies("keeper", values("Echeveria 'Perle'"));
    await decide(cultivar.caseId);
    expect(rowOf(cultivar.speciesId)?.parentSpecies?.id).toBe(genus.speciesId);
  });

  it("refuses the approval while the species is not approved; nothing is decided", async () => {
    await world.proposeSpecies("other", values("Monstera deliciosa"));
    const cultivar = await world.proposeSpecies("keeper", values("Monstera deliciosa 'Albo'"));
    const r = await decide(cultivar.caseId);
    expect(r).toMatchObject({
      ok: false,
      error: { code: "review.species_missing", data: { species: "Monstera deliciosa" } },
    });
    expect(world.reviews.rows.find((c) => c.id === cultivar.caseId)?.status).toBe("proposal");
    expect(rowOf(cultivar.speciesId)?.reviewStatus).toBe("proposal");
  });

  it("approves a cultivar without epithet unlinked when its genus has no entry (a hybrid)", async () => {
    await world.approvedSpecies(values("Philodendron erubescens"));
    const cultivar = await world.proposeSpecies("keeper", values("Philodendron 'Pink Princess'"));
    const r = await decide(cultivar.caseId);
    expect(r.ok && r.value.status).toBe("reviewed");
    expect(rowOf(cultivar.speciesId)?.parentSpecies ?? null).toBeNull();
  });

  it("links a cultivar without epithet to no species of the genus, also not by a synonym", async () => {
    await world.approvedSpecies(values("Philodendron erubescens", ["Philodendron"]));
    const cultivar = await world.proposeSpecies("keeper", values("Philodendron 'Pink Princess'"));
    const r = await decide(cultivar.caseId);
    expect(r.ok && r.value.status).toBe("reviewed");
    expect(rowOf(cultivar.speciesId)?.parentSpecies ?? null).toBeNull();
  });

  it("rejects a cultivar without a species as usual", async () => {
    const cultivar = await world.proposeSpecies("keeper", values("Monstera deliciosa 'Albo'"));
    const r = await decide(cultivar.caseId, "rejected", "Keine Sorte");
    expect(r.ok && r.value.status).toBe("rejected");
  });

  it("approves a species without any species link", async () => {
    const species = await world.proposeSpecies("keeper", values("Monstera adansonii"));
    const r = await decide(species.caseId);
    expect(r.ok).toBe(true);
    expect(rowOf(species.speciesId)?.parentSpecies).toBeUndefined();
  });
});
