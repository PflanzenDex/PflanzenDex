// US-VAR-01/02: a well-documented variegated cultivar is its own entry, linked to its species by the GBIF key; any other
// cultivar item is recorded with the reason it was not written (P-10). Fixture Wikidata answers; no network.
import { describe, expect, it } from "vitest";
import type { Candidate } from "../collect/collect.ts";
import type { Matched } from "./match.ts";
import { routedFeed, wikidataEntity, wikidataRoute } from "../source/fake-feed.ts";
import { resolveCultivars } from "./cultivars.ts";

const matchedOf = (canonical: string, key: number): Matched => {
  const [genus = "", epithet = ""] = canonical.split(" ");
  const candidate: Candidate = { name: canonical, wikidataId: null, refs: [], listedBy: [] };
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
      confidence: 99,
      acceptedKey: null,
    },
    sources: [],
  };
};

const ENTITIES = {
  // Documented (English article) and variegated (the name says so): an entry of its own.
  Q6001: wikidataEntity("Q6001", {
    taxon: "Monstera deliciosa 'Albo Variegata'",
    instanceOf: "Q5000",
    descriptions: { en: "variegated cultivar of Monstera deliciosa" },
    sitelinks: { enwiki: "Monstera deliciosa 'Albo Variegata'" },
  }),
  // Documented, but no variegation marker in its names or texts: not written.
  Q6002: wikidataEntity("Q6002", {
    taxon: "Monstera deliciosa 'Thai Constellation'",
    instanceOf: "Q5000",
    sitelinks: { enwiki: "Thai Constellation" },
  }),
  // Variegated by name, but without any article: not documented, not written.
  Q6003: wikidataEntity("Q6003", {
    taxon: "Monstera deliciosa 'Mint Variegata'",
    instanceOf: "Q5000",
  }),
  // Its species is not among the accepted species of this run.
  Q6004: wikidataEntity("Q6004", {
    taxon: "Monstera adansonii 'Variegata'",
    instanceOf: "Q5000",
    sitelinks: { enwiki: "Monstera adansonii" },
  }),
  // A plain species name, not a cultivar.
  Q6005: wikidataEntity("Q6005", { taxon: "Monstera deliciosa", instanceOf: "Q5000" }),
};

const world = (url: URL): unknown => {
  if (url.hostname === "query.wikidata.org") {
    // The genus query lists several genera in one VALUES block (round 5, batched): read them all.
    const genera = [
      ...(
        /VALUES \?prefix \{([^}]*)\}/u.exec(url.searchParams.get("query") ?? "")?.[1] ?? ""
      ).matchAll(/"([A-Za-z]+) "/gu),
    ].map((m) => m[1]);
    const ids = genera.includes("Monstera") ? ["Q6001", "Q6002", "Q6003", "Q6004", "Q6005"] : [];
    return {
      results: {
        bindings: ids.map((id) => ({ item: { value: `http://www.wikidata.org/entity/${id}` } })),
      },
    };
  }
  return wikidataRoute({ cultivar: ["Q5000"], houseplant: ["Q203834"] }, ENTITIES)(url);
};

// The cultivar of a houseplant parent (P171 -> P366) whose genus is not asked for: only the parent query finds it.
const AUREA = wikidataEntity("Q6006", {
  taxon: "Monstera deliciosa 'Aurea Variegata'",
  instanceOf: "Q5000",
  descriptions: { en: "variegated cultivar of Monstera deliciosa" },
  sitelinks: { enwiki: "Aurea Variegata" },
});
const parentWorld = (url: URL): unknown => {
  if (url.hostname === "query.wikidata.org") {
    const query = url.searchParams.get("query") ?? "";
    const ids = query.includes("P171") ? ["Q6006"] : [];
    return {
      results: {
        bindings: ids.map((id) => ({ item: { value: `http://www.wikidata.org/entity/${id}` } })),
      },
    };
  }
  return wikidataRoute(
    { cultivar: ["Q5000"], houseplant: ["Q203834"] },
    { ...ENTITIES, Q6006: AUREA },
  )(url);
};

describe("US-VAR-01 variegated cultivars with a species link", () => {
  it("writes a documented variegated cultivar, linked to its species by the GBIF key, with its sources", async () => {
    const run = await resolveCultivars(routedFeed(world), [
      matchedOf("Monstera deliciosa", 2868241),
    ]);
    expect(run.examined).toBe(5);
    expect(run.cultivars).toHaveLength(1);
    const albo = run.cultivars[0];
    expect(albo).toMatchObject({
      name: "Monstera deliciosa 'Albo Variegata'",
      speciesKey: 2868241,
      wikidataId: "Q6001",
      parts: { genus: "Monstera", epithet: "deliciosa", cultivar: "Albo Variegata" },
    });
    expect(albo?.marker).toMatch(/albo|variegat/iu);
    expect(albo?.sources.map((s) => s.feed)).toEqual(["wikidata", "wikipedia"]);
    expect(albo?.sources[1]?.url).toContain("en.wikipedia.org");
  });

  it("reads the cultivars of a houseplant parent, whatever the genus, and links each to its species (US-BES-12)", async () => {
    const feed = routedFeed(parentWorld);
    const run = await resolveCultivars(feed, [matchedOf("Monstera deliciosa", 2868241)]);
    expect(feed.requested.some((u) => u.includes("P171"))).toBe(true);
    expect(run.cultivars.map((c) => [c.name, c.speciesKey, c.wikidataId])).toContainEqual([
      "Monstera deliciosa 'Aurea Variegata'",
      2868241,
      "Q6006",
    ]);
  });

  it("gives no English name from the article title, which is the Latin name with the cultivar (P-08)", async () => {
    const run = await resolveCultivars(routedFeed(world), [
      matchedOf("Monstera deliciosa", 2868241),
    ]);
    expect(run.cultivars[0]?.en).toBeNull();
    expect(run.cultivars[0]?.de).toBeNull();
  });
});

describe("US-VAR-02 cultivar items that are not written are reported with a reason", () => {
  it("reports each refusal by its reason, so nothing disappears silently (P-10)", async () => {
    const run = await resolveCultivars(routedFeed(world), [
      matchedOf("Monstera deliciosa", 2868241),
    ]);
    const reasons = Object.fromEntries(run.skipped.map((s) => [s.wikidataId, s.reason]));
    expect(reasons).toEqual({
      Q6002: "not-variegated",
      Q6003: "not-documented",
      Q6004: "species-not-matched",
      Q6005: "not-cultivar-name",
    });
  });

  it("asks for the cultivars of ten genera per query, not one query per genus (US-VAR-01, polite pace)", async () => {
    const feed = routedFeed(world);
    const species = Array.from({ length: 23 }, (_, i) =>
      matchedOf(`Zq${"abcdefghijklmnopqrstuvw"[i]} sp`, 900_000 + i),
    );
    await resolveCultivars(feed, species);
    // 23 genera: batches of 10, 10 and 3.
    expect(feed.requested.filter((u) => u.includes("VALUES"))).toHaveLength(3);
  });

  it("writes nothing when the genus has no accepted species in this run", async () => {
    const run = await resolveCultivars(routedFeed(world), [
      matchedOf("Dracaena trifasciata", 11041822),
    ]);
    expect(run.cultivars).toEqual([]);
    expect(run.examined).toBe(0);
  });
});
