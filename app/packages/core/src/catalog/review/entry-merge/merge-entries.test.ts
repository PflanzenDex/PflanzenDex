import { describe, expect, it } from "vitest";
import { linkRow } from "../../species/test-helpers.link";
import { FULL, ReviewWorld } from "../../test-helpers";
import { catalogMergeEntries } from "./merge-entries";
import { catalogMergePreview } from "./preview";
import { InMemoryEntryMerge } from "./test-helpers";

const UNKNOWN = "6f1c2f0e-4b8a-4c52-9d51-0a3f6f2c7e99";
const values = (latinName: string) => ({ ...FULL, latinName, germanName: null, synonyms: [] });

/** Two species, approved entries of the first (both linked), one of the second, two without a species and a proposal. */
async function setup() {
  const w = new ReviewWorld();
  const deliciosa = await w.approvedSpecies(values("Monstera deliciosa"));
  const adansonii = await w.approvedSpecies(values("Monstera adansonii"));
  const entry = async (latinName: string, speciesId?: string) => {
    const made = await w.approvedSpecies(values(latinName));
    if (speciesId) linkRow(w.species.rows, made.speciesId, speciesId);
    return made.speciesId;
  };
  const ids = {
    species: deliciosa.speciesId,
    from: await entry("Monstera deliciosa 'Albo'", deliciosa.speciesId),
    into: await entry("Monstera deliciosa 'Albo Variegata'", deliciosa.speciesId),
    otherSpecies: await entry("Monstera adansonii 'Mint'", adansonii.speciesId),
    loose: await entry("Monstera 'Sport'"),
    looseToo: await entry("Monstera 'Sport Two'"),
    proposal: (await w.proposeSpecies("keeper", values("Monstera 'New'"))).speciesId,
  };
  const entries = new InMemoryEntryMerge();
  const merge = (user: string | null, fromId: string, intoId: string, confirm: unknown = true) =>
    w.call(catalogMergeEntries(w.reviews, w.species, entries), user, { fromId, intoId, confirm });
  const preview = (user: string | null, fromId: string, intoId: string) =>
    catalogMergePreview({ reviews: w.reviews, species: w.species, entries }, user, {
      fromId,
      intoId,
    });
  return { w, ids, entries, merge, preview };
}

const codeOf = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "ok" : r.error?.code);

describe("US-VAR-03 merge two entries of one line", () => {
  it.each(["operator", "reviewer"])(
    "US-VAR-03 %s merges; the answer names no account",
    async (role) => {
      const { ids, entries, merge } = await setup();
      const r = await merge(role, ids.from, ids.into);
      expect(r.ok && r.value).toEqual({ fromId: ids.from, intoId: ids.into });
      expect(entries.calls).toEqual([
        {
          userId: role,
          fromId: ids.from,
          intoId: ids.into,
          wording: { marker: "Klammer", duplicateCorrection: expect.stringContaining("Korrektur") },
        },
      ]);
    },
  );

  it("US-VAR-03 P-04 only a reviewer merges or previews; nothing reaches the store", async () => {
    const { ids, entries, merge, preview } = await setup();
    for (const user of ["keeper", "other"]) {
      expect(codeOf(await merge(user, ids.from, ids.into))).toBe("access.denied");
      expect(codeOf(await preview(user, ids.from, ids.into))).toBe("access.denied");
    }
    expect(codeOf(await merge(null, ids.from, ids.into))).toBe("access.not_signed_in");
    expect(codeOf(await preview(null, ids.from, ids.into))).toBe("access.not_signed_in");
    expect(entries.calls).toEqual([]);
  });

  it("US-VAR-03 without the confirmation nothing is merged", async () => {
    const { ids, entries, merge } = await setup();
    // `null` stands for a missing field: a default argument would turn `undefined` into `true`.
    for (const confirm of [null, false, "true"]) {
      expect(codeOf(await merge("reviewer", ids.from, ids.into, confirm))).toBe("input.invalid");
    }
    expect(entries.calls).toEqual([]);
  });
});

describe("US-VAR-03 which entries can be merged (FR-VAR-01)", () => {
  it("US-VAR-03 allows the same species, two entries without one, and a merged entry without one", async () => {
    const { ids, merge } = await setup();
    expect(codeOf(await merge("reviewer", ids.from, ids.into))).toBe("ok");
    expect(codeOf(await merge("reviewer", ids.loose, ids.looseToo))).toBe("ok");
    expect(codeOf(await merge("reviewer", ids.loose, ids.into))).toBe("ok");
  });

  it.each([
    ["the same entry twice", "from", "from", "review.merge_same_entry"],
    ["a species as the merged entry", "species", "into", "review.entry_not_mergeable"],
    ["a species as the remaining entry", "from", "species", "review.entry_not_mergeable"],
    ["a proposal", "proposal", "into", "review.entry_not_mergeable"],
    ["entries of two species", "from", "otherSpecies", "review.merge_species_differ"],
    ["only the merged entry has a species", "from", "loose", "review.merge_other_direction"],
  ] as const)("US-VAR-03 refuses %s", async (_name, fromKey, intoKey, code) => {
    const { ids, entries, merge, preview } = await setup();
    expect(codeOf(await merge("reviewer", ids[fromKey], ids[intoKey]))).toBe(code);
    expect(codeOf(await preview("reviewer", ids[fromKey], ids[intoKey]))).toBe(code);
    expect(entries.calls).toEqual([]);
  });

  it("US-VAR-03 refuses an entry that does not exist", async () => {
    const { ids, merge, preview } = await setup();
    expect(codeOf(await merge("reviewer", UNKNOWN, ids.into))).toBe("review.entry_not_mergeable");
    expect(codeOf(await preview("reviewer", ids.from, UNKNOWN))).toBe("review.entry_not_mergeable");
  });

  it.each([
    ["refused", "review.entry_not_mergeable"],
    ["conflict", "review.entry_merge_conflict"],
  ] as const)("US-VAR-03 answers %s from the store with %s", async (outcome, code) => {
    const { ids, entries, merge } = await setup();
    entries.outcome = outcome;
    expect(codeOf(await merge("reviewer", ids.from, ids.into))).toBe(code);
  });
});

describe("US-VAR-03 the preview before the merge", () => {
  it("US-VAR-03 shows both entries and the counts, and no account", async () => {
    const { ids, preview } = await setup();
    const r = await preview("reviewer", ids.from, ids.into);
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value).toMatchObject({
      from: {
        id: ids.from,
        latinName: "Monstera deliciosa 'Albo'",
        speciesName: "Monstera deliciosa",
      },
      into: { id: ids.into, speciesName: "Monstera deliciosa" },
      counts: { specimens: 3, careProfiles: 1, wishes: 2 },
    });
    expect(JSON.stringify(r.value)).not.toContain("keeper");
  });

  it("US-VAR-03 refuses ids that are no ids", async () => {
    const { ids, preview } = await setup();
    expect(codeOf(await preview("reviewer", "x", ids.into))).toBe("input.invalid");
  });
});
