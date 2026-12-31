import { describe, expect, it } from "vitest";
import { catalogList } from "./list";
import { speciesPropose } from "../species";
import { FULL, ReviewWorld } from "../test-helpers";

describe("US-BES-10 review list", () => {
  it("US-BES-10 shows open proposals with required-field issues, similar species, count and oldest date", async () => {
    const w = new ReviewWorld();
    await w.approvedSpecies({
      ...FULL,
      latinName: "Sansevieria cylindrica 'Skyline'",
      synonyms: [],
    });
    const a = await w.proposeSpecies("keeper");
    const b = await w.proposeSpecies("other", {
      ...FULL,
      latinName: "Sansevieria cylindrica",
      synonyms: [],
      source: undefined,
    });
    const r = await catalogList(w.reviews, w.species, "reviewer");
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value.open).toBe(2);
    expect(r.value.oldestOpenAt).toBe(w.reviews.rows.find((z) => z.id === a.caseId)?.createdAt);
    const open = r.value.entries.filter((e) => e.reviewCase.status === "proposal");
    const first = open.find((e) => e.reviewCase.id === a.caseId);
    const second = open.find((e) => e.reviewCase.id === b.caseId);
    expect(first?.issues).toEqual([]);
    expect(first?.similar).toEqual([]);
    expect(second?.issues).toEqual([{ field: "source", reason: "source_missing" }]);
    expect(second?.similar.map((s) => s.latinName)).toEqual(["Sansevieria cylindrica 'Skyline'"]);
    expect(second?.species?.latinName).toBe("Sansevieria cylindrica");
  });

  it("US-BES-10 AI-created proposals are marked (FR-BES-06)", async () => {
    const w = new ReviewWorld();
    const p = await w.proposeSpecies("keeper");
    const row = w.reviews.rows.find((z) => z.id === p.caseId);
    if (row) w.reviews.rows[w.reviews.rows.indexOf(row)] = { ...row, status: "ai_unreviewed" };
    const r = await catalogList(w.reviews, w.species, "operator");
    expect(r.ok && r.value.entries.map((e) => e.aiCreated)).toEqual([true]);
  });

  it("US-BES-10 operator batches are listed, marked curated, not counted as open and without approval issues", async () => {
    const w = new ReviewWorld();
    const sp = await w.call(speciesPropose(w.species), "operator", { ...FULL, source: undefined });
    if (!sp.ok) throw new Error(sp.error.code);
    await w.reviews.create("operator", {
      objectKind: "species",
      objectId: sp.value.id,
      status: "curated",
    });
    const r = await catalogList(w.reviews, w.species, "operator");
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value.open).toBe(0);
    expect(r.value.entries).toHaveLength(1);
    expect(r.value.entries[0]).toMatchObject({ issues: [], similar: [], aiCreated: false });
    expect(r.value.entries[0]?.reviewCase.status).toBe("curated");
  });

  it("US-BES-10 an entry of another kind has no species content", async () => {
    const w = new ReviewWorld();
    await w.reviews.create("keeper", {
      objectKind: "label",
      objectId: "6f1c2f0e-4b8a-4c52-9d51-0a3f6f2c7e11",
      status: "proposal",
    });
    const r = await catalogList(w.reviews, w.species, "operator");
    expect(r.ok && r.value.entries[0]?.species).toBeNull();
  });

  it("US-BES-10 P-04 a plant keeper (or a signed-out caller) cannot list proposals of others", async () => {
    const w = new ReviewWorld();
    await w.proposeSpecies("keeper");
    const denied = await catalogList(w.reviews, w.species, "other");
    expect(!denied.ok && denied.error.code).toBe("access.denied");
    const own = await catalogList(w.reviews, w.species, "keeper");
    expect(!own.ok && own.error.code).toBe("access.denied");
    const anonymous = await catalogList(w.reviews, w.species, null);
    expect(!anonymous.ok && anonymous.error.code).toBe("access.not_signed_in");
  });

  it("US-BES-10 an empty list has no open proposals and no oldest date", async () => {
    const w = new ReviewWorld();
    const r = await catalogList(w.reviews, w.species, "operator");
    expect(r.ok && r.value).toEqual({
      open: 0,
      oldestOpenAt: null,
      entries: [],
      duplicates: [],
    });
  });
});

describe("FR-BES-24 similar species past the cap of the search", () => {
  // Fifty approved names contain "zzcap" and sort before "Zzcap" in name order: the capped search shows only them.
  const letters = (i: number) => String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26));
  const plain = (latinName: string) => ({ ...FULL, latinName, germanName: null, synonyms: [] });

  it("FR-BES-24 the proposal's own name among the shown hits does not hide an approved species beyond the cap", async () => {
    const w = new ReviewWorld(50);
    for (let i = 0; i < 50; i++) await w.approvedSpecies(plain(`Ca${letters(i)} zzcap`));
    const approved = await w.proposeSpecies("anna", plain("Zzcap"));
    // Sorted first, so it is shown, and it carries the name as a synonym: the one shown hit of that name is itself.
    const own = await w.proposeSpecies("reviewer", { ...plain("Aaa zzown"), synonyms: ["Zzcap"] });
    w.species.approve(approved.speciesId);
    const r = await catalogList(w.reviews, w.species, "reviewer");
    if (!r.ok) throw new Error(r.error.code);
    const entry = r.value.entries.find((e) => e.species?.id === own.speciesId);
    expect(entry?.similar).toContainEqual({
      id: approved.speciesId,
      latinName: "Zzcap",
      matchedOn: "Zzcap",
    });
  });

  it("FR-BES-24 an approved species with the proposal's name beyond the cap is listed as similar", async () => {
    const w = new ReviewWorld(50);
    for (let i = 0; i < 50; i++) await w.approvedSpecies(plain(`Ca${letters(i)} zzcap`));
    // Two keepers propose the same name; the first is approved afterwards, so the second one has it as a match.
    const first = await w.proposeSpecies("anna", plain("Zzcap"));
    const second = await w.proposeSpecies("ben", plain("Zzcap"));
    w.species.approve(first.speciesId);
    const r = await catalogList(w.reviews, w.species, "reviewer");
    if (!r.ok) throw new Error(r.error.code);
    const entry = r.value.entries.find((e) => e.species?.id === second.speciesId);
    expect(entry?.similar).toContainEqual({
      id: first.speciesId,
      latinName: "Zzcap",
      matchedOn: "Zzcap",
    });
  });
});

describe("US-BES-10 approved Latin names in the review list", () => {
  const TWIN = { ...FULL, synonyms: [] };

  it("US-BES-10 an open proposal whose Latin name an approved species has carries the name issue and keeps its similar species; a free one has none", async () => {
    const w = new ReviewWorld();
    const open = await w.proposeSpecies("keeper", TWIN);
    const twin = await w.approvedSpecies(TWIN);
    const free = await w.proposeSpecies("other", { ...TWIN, latinName: "Aloe vera" });
    const r = await catalogList(w.reviews, w.species, "reviewer");
    if (!r.ok) throw new Error(r.error.code);
    const entryOf = (caseId: string) => r.value.entries.find((e) => e.reviewCase.id === caseId);
    expect(entryOf(open.caseId)?.issues).toEqual([{ field: "latinName", reason: "name_approved" }]);
    expect(entryOf(open.caseId)?.similar).toEqual([
      { id: twin.speciesId, latinName: "Dracaena trifasciata", matchedOn: "Dracaena trifasciata" },
    ]);
    expect(entryOf(free.caseId)?.issues).toEqual([]);
    expect(entryOf(free.caseId)?.similar).toEqual([]);
  });

  it("US-BES-10 duplicates lists the approved Latin names that two or more species hold, and no open proposal", async () => {
    const w = new ReviewWorld();
    const first = await w.proposeSpecies("anna", TWIN);
    const second = await w.proposeSpecies("ben", TWIN);
    await w.proposeSpecies("cara", TWIN);
    w.species.approve(first.speciesId);
    w.species.approve(second.speciesId);
    await w.approvedSpecies({ ...TWIN, latinName: "Aloe vera" });
    const r = await catalogList(w.reviews, w.species, "reviewer");
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value.duplicates).toEqual([
      {
        latinName: "Dracaena trifasciata",
        species: [
          { id: first.speciesId, latinName: "Dracaena trifasciata" },
          { id: second.speciesId, latinName: "Dracaena trifasciata" },
        ],
      },
    ]);
  });

  it("US-BES-10 duplicates is empty when no approved Latin name is held twice", async () => {
    const w = new ReviewWorld();
    await w.approvedSpecies(TWIN);
    await w.proposeSpecies("keeper", { ...TWIN, latinName: "Aloe vera" });
    const r = await catalogList(w.reviews, w.species, "reviewer");
    expect(r.ok && r.value.duplicates).toEqual([]);
  });
});

describe("US-BES-10 Q-164 near-spelling duplicates", () => {
  it("US-BES-10 Q-164 a proposal one edit away from an approved Latin name gets the hint, and approval stays possible", async () => {
    const w = new ReviewWorld();
    const aloe = await w.approvedSpecies({ ...FULL, latinName: "Aloe vera", synonyms: [] });
    const p = await w.proposeSpecies("keeper", { ...FULL, latinName: "Aloe verra", synonyms: [] });
    const r = await catalogList(w.reviews, w.species, "reviewer");
    if (!r.ok) throw new Error(r.error.code);
    const entry = r.value.entries.find((e) => e.reviewCase.id === p.caseId);
    expect(entry?.nearSpelling).toEqual([
      { id: aloe.speciesId, latinName: "Aloe vera", distance: 1 },
    ]);
    expect(entry?.issues).toEqual([]);
  });

  it("US-BES-10 Q-164 an equal normalized name is no near-spelling hint; it stays a name issue", async () => {
    const w = new ReviewWorld();
    const p = await w.proposeSpecies("keeper", { ...FULL, latinName: "aloe  VERA", synonyms: [] });
    await w.approvedSpecies({ ...FULL, latinName: "Aloe vera", synonyms: [] });
    const r = await catalogList(w.reviews, w.species, "reviewer");
    if (!r.ok) throw new Error(r.error.code);
    const entry = r.value.entries.find((e) => e.reviewCase.id === p.caseId);
    expect(entry?.nearSpelling).toEqual([]);
    expect(entry?.issues.map((i) => i.reason)).toEqual(["name_approved"]);
  });

  it("US-BES-10 Q-164 Latin names at distance 3 get no hint; open proposals are no candidates", async () => {
    const w = new ReviewWorld();
    await w.approvedSpecies({ ...FULL, latinName: "Aloe vera", synonyms: [] });
    await w.proposeSpecies("other", { ...FULL, latinName: "Aloe vrrrr", synonyms: [] });
    const p = await w.proposeSpecies("keeper", { ...FULL, latinName: "Aloe verra", synonyms: [] });
    const r = await catalogList(w.reviews, w.species, "reviewer");
    if (!r.ok) throw new Error(r.error.code);
    const entry = r.value.entries.find((e) => e.reviewCase.id === p.caseId);
    expect(entry?.nearSpelling.map((n) => n.latinName)).toEqual(["Aloe vera"]);
    const far = r.value.entries.find((e) => e.species?.latinName === "Aloe vrrrr");
    expect(far?.nearSpelling).toEqual([]);
  });
});

describe("US-VAR-01 an alias that another entry holds", () => {
  it("US-VAR-01 shows the reviewer the approved entry that holds the proposed alias as a trade name, and changes nothing", async () => {
    const w = new ReviewWorld();
    const held = await w.approvedSpecies({
      ...FULL,
      latinName: "Monstera deliciosa 'Thai Constellation'",
      synonyms: [],
    });
    const i = w.species.rows.findIndex((z) => z.id === held.speciesId);
    const row = w.species.rows[i];
    if (!row) throw new Error("missing");
    const trade = { field: "trade" as const, norm: "monstera galaxy", display: "Monstera Galaxy" };
    w.species.rows[i] = { ...row, names: [...row.names, trade] };
    const before = w.species.rows[i];
    const p = await w.proposeSpecies("keeper", {
      ...FULL,
      latinName: "Monstera deliciosa 'Sternenhimmel'",
      synonyms: ["Monstera Galaxy"],
    });
    const r = await catalogList(w.reviews, w.species, "reviewer");
    if (!r.ok) throw new Error(r.error.code);
    const entry = r.value.entries.find((e) => e.reviewCase.id === p.caseId);
    expect(entry?.similar).toEqual([
      { id: held.speciesId, latinName: row.latinName, matchedOn: "Monstera Galaxy" },
    ]);
    expect(entry?.reviewCase.status).toBe("proposal");
    expect(w.species.rows[i]).toBe(before);
  });
});
