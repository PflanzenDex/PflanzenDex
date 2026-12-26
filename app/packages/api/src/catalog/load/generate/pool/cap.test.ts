// US-POK-02, round 5: the pool cap ranks the accepted species by evidence and keeps the top POOL_LIMIT; every species it
// cuts is recorded with its rank and sources (P-10). Fixtures only; no network.
import { describe, expect, it } from "vitest";
import type { Candidate, SourceRef } from "../collect/collect.ts";
import type { Listing } from "../collect/listing.ts";
import type { ItemFacts } from "../collect/wikidata.ts";
import { nameKey } from "../identity.ts";
import type { Matched } from "../resolve/match.ts";
import type { StartKeys } from "../rows/row-types.ts";
import { POOL_LIMIT, capPool } from "./cap.ts";
import { cutOffDocument, poolLine } from "./cap-output.ts";

const AT = "2026-12-18T00:00:00Z";
const listing = (
  role: Listing["role"],
  kind: Listing["kind"],
  wiki: Listing["wiki"],
  title: string,
): Listing => ({
  role,
  kind,
  wiki,
  title,
  url: `https://example.org/${title.replaceAll(" ", "_")}`,
  retrievedAt: AT,
});

// Tier 1: an explicit houseplant list, the English category "House plants", the Wikidata houseplant use.
const LIST = listing("houseplant", "list", "en", "List of houseplants");
const EN_CATEGORY = listing("houseplant", "category", "en", "Category:House plants");
const WIKIDATA_USE = listing("houseplant", "wikidata", "wikidata", "Q203834");
// Not tier 1: a German houseplant category.
const DE_CATEGORY = listing("houseplant", "category", "de", "Zimmerpflanze");

const DE_REF: SourceRef = {
  feed: "wikipedia",
  title: "Monstera",
  url: "https://de.wikipedia.org/wiki/Monstera",
  license: "CC-BY-SA-4.0",
  retrievedAt: AT,
};

interface Options {
  readonly refs?: readonly SourceRef[];
  readonly wikidataId?: string | null;
}

/** A matched candidate of an accepted species with the given GBIF key and sources. */
function species(
  canonical: string,
  key: number,
  listedBy: readonly Listing[],
  options: Options = {},
): Matched {
  const [genus = "", epithet = ""] = canonical.split(" ");
  const candidate: Candidate = {
    name: canonical,
    wikidataId: options.wikidataId ?? null,
    refs: options.refs ?? [],
    listedBy,
  };
  return {
    candidate,
    parts: { genus, epithet, cultivar: null },
    gbif: {
      key,
      canonicalName: canonical,
      rank: "SPECIES",
      kingdom: "Plantae",
      family: "Araceae",
      status: "ACCEPTED",
      matchType: "EXACT",
      confidence: 100,
      acceptedKey: key,
    },
    sources: [],
  };
}

const NO_STARTS: StartKeys = { gbifKeys: new Set(), nameKeys: new Set() };
const NO_ITEMS = new Map<string, ItemFacts>();

describe("US-POK-02 the evidence tier ranks the species before the source count", () => {
  it("ranks tier 1 (a houseplant list, the Wikidata use, en House plants) before tier 2 (a German article) before tier 3", () => {
    const matched = [
      species("Aaa tertia", 1, [DE_CATEGORY]),
      species("Bbb secunda", 2, [DE_CATEGORY], { refs: [DE_REF] }),
      species("Ccc prima", 3, [WIKIDATA_USE]),
      species("Ddd prima", 4, [LIST]),
      species("Eee prima", 5, [EN_CATEGORY]),
    ];
    const pool = capPool(matched, NO_ITEMS, NO_STARTS, 5);
    expect(pool.cut).toEqual([]);
    expect(pool.tiers).toEqual({
      "1": { eligible: 3, kept: 3, cut: 0 },
      "2": { eligible: 1, kept: 1, cut: 0 },
      "3": { eligible: 1, kept: 1, cut: 0 },
    });
    const order = capPool(matched, NO_ITEMS, NO_STARTS, 2).kept.map((m) => m.gbif.key);
    expect(order).toEqual([3, 4]);
  });

  it("takes a German article from the Wikidata sitelink of the candidate too (tier 2)", () => {
    const items = new Map<string, ItemFacts>([
      ["Q42", { sitelinks: { dewiki: "Monstera" } } as unknown as ItemFacts],
    ]);
    const matched = [
      species("Aaa tertia", 1, [DE_CATEGORY]),
      species("Bbb secunda", 2, [DE_CATEGORY], { wikidataId: "Q42" }),
    ];
    const pool = capPool(matched, items, NO_STARTS, 1);
    expect(pool.kept.map((m) => m.gbif.key)).toEqual([2]);
    expect(pool.tiers["2"]).toEqual({ eligible: 1, kept: 1, cut: 0 });
  });

  it("ranks by the number of distinct sources within a tier, more sources first (US-POK-02)", () => {
    const matched = [
      species("Aaa one", 1, [DE_CATEGORY]),
      species("Bbb three", 2, [
        DE_CATEGORY,
        listing("houseplant", "category", "de", "Liste A"),
        listing("houseplant", "category", "de", "Liste B"),
      ]),
    ];
    const pool = capPool(matched, NO_ITEMS, NO_STARTS, 1);
    expect(pool.kept.map((m) => m.gbif.key)).toEqual([2]);
    expect(pool.cut.map((c) => [c.canonicalName, c.sources])).toEqual([["Aaa one", 1]]);
  });

  it("breaks the remaining ties by the canonical name in plain order (US-POK-02)", () => {
    const matched = [
      species("Zeta plant", 1, [DE_CATEGORY]),
      species("Alpha plant", 2, [DE_CATEGORY]),
    ];
    const pool = capPool(matched, NO_ITEMS, NO_STARTS, 1);
    expect(pool.kept.map((m) => m.gbif.key)).toEqual([2]);
    expect(pool.cut[0]).toMatchObject({ rank: 2, canonicalName: "Zeta plant" });
  });
});

describe("US-POK-02 the cut keeps the top species and records each cut species (P-10)", () => {
  it("cuts below the limit and records each cut species with its rank, tier and sources", () => {
    const matched = [
      species("Aaa first", 1, [EN_CATEGORY]),
      species("Bbb second", 2, [LIST]),
      species("Ccc third", 3, [DE_CATEGORY]),
      species("Ddd fourth", 4, [DE_CATEGORY], { refs: [DE_REF] }),
      species("Eee fifth", 5, [DE_CATEGORY]),
    ];
    const pool = capPool(matched, NO_ITEMS, NO_STARTS, 3);
    expect(pool.eligible).toBe(5);
    expect(pool.kept.map((m) => m.gbif.key)).toEqual([1, 2, 4]);
    expect(pool.keptSpecies).toBe(3);
    expect(pool.cut.map((c) => [c.rank, c.canonicalName, c.tier, c.sources, c.hasDe])).toEqual([
      [4, "Ccc third", 3, 1, false],
      [5, "Eee fifth", 3, 1, false],
    ]);
    expect(pool.cut[0]?.listings).toEqual([DE_CATEGORY]);
    expect(pool.tiers).toEqual({
      "1": { eligible: 2, kept: 2, cut: 0 },
      "2": { eligible: 1, kept: 1, cut: 0 },
      "3": { eligible: 2, kept: 0, cut: 2 },
    });
  });

  it("keeps every species when the limit is not reached (nothing cut)", () => {
    const pool = capPool([species("Aaa one", 1, [LIST])], NO_ITEMS, NO_STARTS, 3);
    expect(pool.kept).toHaveLength(1);
    expect(pool.cut).toEqual([]);
  });

  it("applies the default limit of 800 species to a synthetic set of 900 (US-POK-02)", () => {
    const matched = Array.from({ length: 900 }, (_, i) =>
      species(`Zz${String(i).padStart(4, "0")} sp`, 1000 + i, [DE_CATEGORY]),
    );
    const pool = capPool(matched, NO_ITEMS, NO_STARTS);
    expect(pool.limit).toBe(POOL_LIMIT);
    expect(POOL_LIMIT).toBe(800);
    expect(pool.kept).toHaveLength(800);
    expect(pool.cut).toHaveLength(100);
    expect(pool.cut[0]?.rank).toBe(801);
    expect(pool.cut.at(-1)?.rank).toBe(900);
  });
});

describe("US-POK-02 start-list duplicates are kept and do not count toward the limit", () => {
  it("keeps a start-list duplicate outside the count and cuts the next species by the rule", () => {
    const starts: StartKeys = { gbifKeys: new Set([1]), nameKeys: new Set() };
    const matched = [
      species("Aaa start", 1, [DE_CATEGORY]),
      species("Bbb top", 2, [LIST]),
      species("Ccc low", 3, [DE_CATEGORY]),
    ];
    const pool = capPool(matched, NO_ITEMS, starts, 1);
    expect(pool.startDuplicates).toBe(1);
    expect(pool.eligible).toBe(2);
    expect(pool.kept.map((m) => m.gbif.key)).toEqual([1, 2]);
    expect(pool.cut.map((c) => c.canonicalName)).toEqual(["Ccc low"]);
  });

  it("counts a name-key start duplicate the same way as a GBIF-key one", () => {
    const startKey = nameKey({ genus: "Aaa", epithet: "start", cultivar: null });
    const starts: StartKeys = { gbifKeys: new Set(), nameKeys: new Set([startKey]) };
    const pool = capPool([species("Aaa start", 1, [DE_CATEGORY])], NO_ITEMS, starts, 1);
    expect(pool.startDuplicates).toBe(1);
    expect(pool.eligible).toBe(0);
    expect(pool.kept).toHaveLength(1);
  });
});

describe("US-POK-02 names that fold into one species count once", () => {
  it("counts the species of one GBIF key once and keeps every name of it", () => {
    const matched = [
      species("Dracaena one", 7, [LIST]),
      species("Sansevieria one", 7, [DE_CATEGORY]),
      species("Aaa other", 8, [DE_CATEGORY]),
    ];
    const pool = capPool(matched, NO_ITEMS, NO_STARTS, 1);
    expect(pool.eligible).toBe(2);
    expect(pool.kept.map((m) => m.candidate.name)).toEqual(["Dracaena one", "Sansevieria one"]);
    expect(pool.cut.map((c) => [c.gbifKey, c.tier])).toEqual([[8, 3]]);
  });
});

describe("US-POK-02 the cut-off file and the log line", () => {
  it("writes the limit, the counts, the tiers and the cut species, and no kept species", () => {
    const pool = capPool(
      [species("Aaa one", 1, [LIST]), species("Bbb two", 2, [DE_CATEGORY])],
      NO_ITEMS,
      NO_STARTS,
      1,
    );
    const document = cutOffDocument(pool);
    expect(document).toEqual({
      limit: 1,
      eligible: 2,
      startDuplicates: 0,
      keptSpecies: 1,
      tiers: pool.tiers,
      cut: pool.cut,
    });
    expect(document).not.toHaveProperty("kept");
    expect(document.cut[0]).toMatchObject({ rank: 2, canonicalName: "Bbb two", tier: 3 });
  });

  it("logs the species kept and cut in the unit of the limit, and the names that go on (P-10)", () => {
    const pool = capPool(
      [species("Aaa one", 1, [LIST]), species("Bbb two", 2, [DE_CATEGORY])],
      NO_ITEMS,
      NO_STARTS,
      1,
    );
    expect(poolLine(pool)).toBe(
      "pool: 1 species kept (limit 1 counted, 0 start-list duplicates outside the count), 1 species cut; 1 names go on to names and cultivars",
    );
  });
});
