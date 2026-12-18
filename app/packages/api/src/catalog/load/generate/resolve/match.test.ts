// US-POK-02: a candidate becomes a row only when GBIF accepts it as a plant species; every other verdict is a recorded skip.
// Fixture answers follow the GBIF species/match and species/{key} shapes that the generator reads; no network.
import { describe, expect, it } from "vitest";
import type { Candidate } from "../collect/collect.ts";
import { FeedError } from "../source/client.ts";
import { fakeFeed } from "../source/fake-feed.ts";
import { FUZZY_MIN_CONFIDENCE, resolveAll, resolveName } from "./match.ts";

const candidate = (name: string): Candidate => ({ name, wikidataId: null, refs: [], listedBy: [] });

const species = (over: Record<string, unknown>) => ({
  usageKey: 2868241,
  canonicalName: "Monstera deliciosa",
  rank: "SPECIES",
  kingdom: "Plantae",
  family: "Araceae",
  status: "ACCEPTED",
  matchType: "EXACT",
  confidence: 99,
  ...over,
});

const MONSTERA = "name=Monstera%20deliciosa";

describe("US-POK-02 GBIF match of candidate names", () => {
  it("accepts an accepted plant species with its accepted name, key and family", async () => {
    const feed = fakeFeed({ [MONSTERA]: species({}) });
    const run = await resolveAll(feed, [candidate("Monstera deliciosa")]);
    expect(run.skipped).toEqual([]);
    expect(run.matched).toHaveLength(1);
    expect(run.matched[0]?.gbif).toMatchObject({
      key: 2868241,
      canonicalName: "Monstera deliciosa",
      family: "Araceae",
    });
    expect(run.matched[0]?.parts).toEqual({
      genus: "Monstera",
      epithet: "deliciosa",
      cultivar: null,
    });
    expect(run.matched[0]?.sources).toHaveLength(1);
  });

  it("folds a synonym into its accepted name by a second request for the accepted key", async () => {
    const feed = fakeFeed({
      "name=Sansevieria%20trifasciata": species({
        usageKey: 2770610,
        canonicalName: "Sansevieria trifasciata",
        status: "SYNONYM",
        acceptedUsageKey: 11041822,
        confidence: 98,
      }),
      "species/11041822": {
        key: 11041822,
        canonicalName: "Dracaena trifasciata",
        rank: "SPECIES",
        kingdom: "Plantae",
        family: "Asparagaceae",
        taxonomicStatus: "ACCEPTED",
      },
    });
    const verdict = await resolveName(feed, "Sansevieria trifasciata");
    expect(verdict).toMatchObject({
      accepted: { gbif: { key: 11041822, canonicalName: "Dracaena trifasciata" } },
    });
    expect("accepted" in verdict && verdict.accepted.sources).toHaveLength(2);
  });

  it("skips a text the name rule rejects as invalid-name, without a request", async () => {
    const feed = fakeFeed({});
    const run = await resolveAll(feed, [candidate("Pflanze (Efeu)")]);
    expect(run.matched).toEqual([]);
    expect(run.skipped).toEqual([
      expect.objectContaining({ candidate: "Pflanze (Efeu)", reason: "invalid-name" }),
    ]);
    expect(feed.requested).toEqual([]);
  });

  it("skips a genus name as a higher rank, and a cultivar name as its own kind, without a request", async () => {
    const feed = fakeFeed({});
    const run = await resolveAll(feed, [
      candidate("Monstera"),
      candidate("Monstera deliciosa 'Albo Variegata'"),
    ]);
    expect(run.skipped.map((s) => s.reason)).toEqual(["higher-rank", "cultivar-name"]);
    expect(feed.requested).toEqual([]);
  });

  it("skips a name GBIF does not match (matchType NONE) as unresolved", async () => {
    const feed = fakeFeed({ "name=Foo%20bar": { matchType: "NONE", note: "no match" } });
    const run = await resolveAll(feed, [candidate("Foo bar")]);
    expect(run.skipped).toEqual([expect.objectContaining({ reason: "unresolved" })]);
  });

  it("skips a higher-rank match (HIGHERRANK) as higher-rank", async () => {
    const feed = fakeFeed({ [MONSTERA]: species({ matchType: "HIGHERRANK", rank: "GENUS" }) });
    const run = await resolveAll(feed, [candidate("Monstera deliciosa")]);
    expect(run.skipped.map((s) => s.reason)).toEqual(["higher-rank"]);
  });

  it("skips a record outside the plant kingdom as not-plant", async () => {
    const feed = fakeFeed({ [MONSTERA]: species({ kingdom: "Animalia" }) });
    const run = await resolveAll(feed, [candidate("Monstera deliciosa")]);
    expect(run.skipped).toEqual([
      expect.objectContaining({ reason: "not-plant", detail: "Animalia" }),
    ]);
  });

  it("skips a genus or family record as higher-rank, and a variety as infraspecific", async () => {
    const feed = fakeFeed({
      "name=Monstera%20deliciosa": species({ rank: "GENUS" }),
    });
    const genus = await resolveAll(feed, [candidate("Monstera deliciosa")]);
    expect(genus.skipped[0]?.reason).toBe("higher-rank");
    const variety = await resolveAll(fakeFeed({ [MONSTERA]: species({ rank: "VARIETY" }) }), [
      candidate("Monstera deliciosa"),
    ]);
    expect(variety.skipped[0]?.reason).toBe("infraspecific");
  });

  it("skips a fuzzy match under the confidence floor and accepts one at it", async () => {
    const low = await resolveAll(
      fakeFeed({
        [MONSTERA]: species({ matchType: "FUZZY", confidence: FUZZY_MIN_CONFIDENCE - 1 }),
      }),
      [candidate("Monstera deliciosa")],
    );
    expect(low.skipped.map((s) => s.reason)).toEqual(["fuzzy-low-confidence"]);
    const high = await resolveAll(
      fakeFeed({ [MONSTERA]: species({ matchType: "FUZZY", confidence: FUZZY_MIN_CONFIDENCE }) }),
      [candidate("Monstera deliciosa")],
    );
    expect(high.matched).toHaveLength(1);
  });

  it("skips a doubtful status as not-accepted", async () => {
    const feed = fakeFeed({ [MONSTERA]: species({ status: "DOUBTFUL" }) });
    const run = await resolveAll(feed, [candidate("Monstera deliciosa")]);
    expect(run.skipped).toEqual([
      expect.objectContaining({ reason: "not-accepted", detail: "DOUBTFUL" }),
    ]);
  });

  it("records a source that did not answer as a skip with its reason, and goes on with the next name (P-10)", async () => {
    const failed = new FeedError(
      "gbif",
      "https://api.gbif.org/v1/species/match?name=Monstera%20deliciosa",
      500,
      5,
    );
    const feed = fakeFeed({
      [MONSTERA]: failed,
      "name=Ficus%20elastica": species({ canonicalName: "Ficus elastica", usageKey: 3084200 }),
    });
    const run = await resolveAll(feed, [
      candidate("Monstera deliciosa"),
      candidate("Ficus elastica"),
    ]);
    expect(run.skipped).toEqual([
      expect.objectContaining({ candidate: "Monstera deliciosa", reason: "source-error" }),
    ]);
    expect(run.matched.map((m) => m.gbif.canonicalName)).toEqual(["Ficus elastica"]);
  });
});
