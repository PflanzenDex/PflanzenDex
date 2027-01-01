import { describe, expect, it } from "vitest";
import { execute } from "../../kernel";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import type { TaxonCardRow } from "../../pokedex";
import { InMemoryWishes } from "../../wishlist/test-helpers";
import { InMemoryPostponements } from "../postponement/test-helpers";
import { discoverDecide, discoverPreview } from "./index";

// US-KI-09 (issue 3450): what the drafts inbox lists for a Discover draft is what adopting it writes.
const NOW = new Date("2026-10-02T23:30:00Z");
const row = (latinName: string, imageUrl: string | null): TaxonCardRow => ({
  latinName,
  genus: latinName.split(" ")[0] ?? latinName,
  family: "Asphodelaceae",
  order: "Asparagales",
  summary: null,
  summaryLanguage: null,
  imageUrl,
  pageUrl: "https://de.wikipedia.org/wiki/X",
  genusSpeciesCount: null,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null },
});
const FACTS = [
  {
    speciesId: "a1",
    latinName: "Aloe vera",
    germanName: "Echte Aloe",
    difficulty: 2,
    lightZone: 3,
  },
];
const STOCK = [
  { zoneId: "z2", name: "Lampe 2", count: 0 },
  { zoneId: "z3", name: "Lampe 3", count: 0 },
];

/** A picture credit of the catalog (US-POK-03): the Commons file page, a free license and the author. */
const CREDIT = {
  fileUrl: "https://commons.wikimedia.org/wiki/File:Aloe.jpg",
  license: "CC-BY-SA-4.0",
  author: "Anna Beispiel",
} as const;

/**
 * One account with two suggested species: one with catalog facts, one without any; `credit` is the picture credit of the
 * first one. `reads` counts the catalog reads.
 */
function world(credit: TaxonCardRow["imageCredit"] = null) {
  const wishes = new InMemoryWishes({ anna: ["z2", "z3"] });
  let reads = 0;
  const deps = {
    ownership: {
      specimens: { list: async () => [] },
      species: { find: async () => null, findMany: async () => [] },
    },
    tree: {
      tree: async () => {
        reads += 1;
        return [
          { ...row("Aloe vera", "https://upload.example/x.jpg"), imageCredit: credit },
          row("Haworthia fasciata", null),
        ];
      },
      facts: async () => FACTS,
      appRarity: async () => ({ participants: 0, owners: new Map() }),
    },
    wishes,
    postponements: new InMemoryPostponements(),
    stock: { stock: async () => STOCK },
    clock: () => NOW,
  };
  const adopt = (species: string, decision: "yes" | "no") =>
    execute(
      discoverDecide(deps),
      { idempotency: new InMemoryIdempotencyStore() },
      {
        context: { userId: "anna" },
        input: { species, decision, timeZone: "Europe/Berlin" },
        idempotencyKey: "k",
      },
    );
  return { wishes, deps, adopt, reads: () => reads };
}

describe("US-KI-09 KI-R3 the preview of a Discover draft is what adopting writes", () => {
  it.each(["yes", "no"] as const)(
    "US-KI-09 every value of the wish a %s writes is listed, with the name of the target zone",
    async (decision) => {
      const w = world();
      const [preview] = await discoverPreview(w.deps, "anna", ["aloe VERA"]);
      await w.adopt("aloe VERA", decision);
      const wish = w.wishes.rows[0];
      expect(preview).toEqual({
        outcome: "writes",
        values: {
          german: wish?.german,
          zoneName: STOCK.find((z) => z.zoneId === wish?.targetZoneId)?.name,
          difficulty: wish?.difficulty,
          reasoning: wish?.reasoning,
          imageUrl: wish?.imageUrl,
          imageSource: wish?.imageSource,
          license: wish?.license,
        },
      });
      expect(preview).toMatchObject({
        values: { german: "Echte Aloe", zoneName: "Lampe 3", difficulty: 2 },
      });
    },
  );

  it.each(["yes", "no"] as const)(
    "US-KI-09 a preview lists the real license of the card's picture, as a %s writes it",
    async (decision) => {
      const w = world(CREDIT);
      const [preview] = await discoverPreview(w.deps, "anna", ["aloe VERA"]);
      await w.adopt("aloe VERA", decision);
      expect(w.wishes.rows[0]?.license).toBe("CC-BY-SA-4.0");
      expect(preview).toMatchObject({
        outcome: "writes",
        values: { imageUrl: "https://upload.example/x.jpg", license: "CC-BY-SA-4.0" },
      });
      expect(preview).toMatchObject({ values: { license: w.wishes.rows[0]?.license } });
    },
  );

  it("US-KI-09 a value nobody knows is null, as the wish holds it (P-08)", async () => {
    const w = world();
    const [preview] = await discoverPreview(w.deps, "anna", ["Haworthia fasciata"]);
    expect(preview).toMatchObject({
      outcome: "writes",
      values: {
        german: null,
        zoneName: null,
        difficulty: null,
        imageUrl: null,
        imageSource: null,
        license: null,
      },
    });
  });

  it("US-KI-09 a species with a wish already is told as such, and adopting writes nothing", async () => {
    const w = world();
    await w.adopt("Aloe vera", "yes");
    expect(await discoverPreview(w.deps, "anna", ["Aloe vera"])).toEqual([
      { outcome: "already_wished" },
    ]);
    expect(await w.adopt("Aloe vera", "no")).toMatchObject({ ok: true, value: { saved: false } });
    expect(w.wishes.rows).toHaveLength(1);
  });

  it("US-KI-09 a species that is no longer suggested is told as such, and adopting is refused", async () => {
    const w = world();
    expect(await discoverPreview(w.deps, "anna", ["Unbekannt rara"])).toEqual([
      { outcome: "not_suggested" },
    ]);
    const r = await w.adopt("Unbekannt rara", "yes");
    expect(!r.ok && r.error.code).toBe("discover.not_suggested");
  });

  it("US-KI-09 NFR-12 the account is read once for all drafts, and not at all without one", async () => {
    const w = world();
    const previews = await discoverPreview(w.deps, "anna", [
      "Aloe vera",
      "Haworthia fasciata",
      "Unbekannt rara",
    ]);
    expect(previews).toHaveLength(3);
    expect(w.reads()).toBe(1);
    expect(await discoverPreview(w.deps, "anna", [])).toEqual([]);
    expect(w.reads()).toBe(1);
  });
});
