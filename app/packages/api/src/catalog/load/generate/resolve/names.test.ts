// US-POK-02: a common name or a German family name is kept only with its cited source (P-08); the Latin name never is.
import { describe, expect, it } from "vitest";
import type { ItemFacts } from "../collect/wikidata.ts";
import {
  FAKE_RETRIEVED_AT,
  routedFeed,
  wikidataEntity,
  wikidataRoute,
} from "../source/fake-feed.ts";
import { commonName, createFamilyNames, isCommonName } from "./names.ts";

const LATIN = ["Monstera deliciosa"];

const item = (over: Partial<ItemFacts>): ItemFacts => ({
  id: "Q100",
  url: "https://www.wikidata.org/wiki/Q100",
  retrievedAt: FAKE_RETRIEVED_AT,
  taxonName: "Monstera deliciosa",
  instanceOf: [],
  labels: {},
  descriptions: {},
  sitelinks: {},
  ...over,
});

describe("US-POK-02 common names", () => {
  it("accepts a single German word as a common name", () => {
    expect(isCommonName("Fensterblatt", LATIN)).toBe(true);
  });

  it("refuses the Latin name, its genus, a species name and a bracketed title", () => {
    expect(isCommonName("Monstera deliciosa", LATIN)).toBe(false);
    expect(isCommonName("Monstera", LATIN)).toBe(false);
    expect(isCommonName("Monstera deliciosa Liebm.", LATIN)).toBe(false);
    expect(isCommonName("Fensterblatt (Pflanze)", LATIN)).toBe(false);
    expect(isCommonName("  ", LATIN)).toBe(false);
  });

  it("accepts two-word English names that read as binomials, and an apostrophe inside a word (US-POK-02)", () => {
    expect(isCommonName("Snake plant", LATIN)).toBe(true);
    expect(isCommonName("Peace lily", LATIN)).toBe(true);
    expect(isCommonName("Baby's tears", LATIN)).toBe(true);
  });

  it("refuses a quoted cultivar or trade name as a common name (US-POK-02, P-08)", () => {
    expect(isCommonName("Monstera 'Albo Variegata'", LATIN)).toBe(false);
    expect(isCommonName("„Albo“", LATIN)).toBe(false);
  });

  it("takes the German label of the item with its Wikidata source", () => {
    const got = commonName(item({ labels: { de: "Fensterblatt" } }), "de", LATIN);
    expect(got).toEqual({
      value: "Fensterblatt",
      feed: "wikidata",
      url: "https://www.wikidata.org/wiki/Q100",
      license: "CC0-1.0",
      retrievedAt: FAKE_RETRIEVED_AT,
    });
  });

  it("falls back to the article title of the language, with the article URL and its licence", () => {
    const got = commonName(
      item({ labels: { de: "Monstera" }, sitelinks: { dewiki: "Fensterblatt" } }),
      "de",
      LATIN,
    );
    expect(got).toMatchObject({
      value: "Fensterblatt",
      feed: "wikipedia",
      url: "https://de.wikipedia.org/wiki/Fensterblatt",
      license: "CC-BY-SA-4.0",
    });
  });

  it("gives no common name without an item or without a citable value (P-08)", () => {
    expect(commonName(undefined, "en", LATIN)).toBeNull();
    expect(commonName(item({ labels: { en: "Monstera deliciosa" } }), "en", LATIN)).toBeNull();
  });
});

describe("US-POK-02 German family names", () => {
  const READ_AT = "2026-12-18T10:00:00.000Z";

  it("takes the German family name from the start list without a request, cited by its file, its licence and the run's time (US-POK-02, P-08)", async () => {
    const feed = routedFeed(() => undefined);
    const got = await createFamilyNames(feed, READ_AT).germanFor("Asparagaceae");
    expect(got).toEqual({
      value: "Spargelgewächse",
      feed: "start-list",
      url: "https://github.com/PflanzenDex/PflanzenDex/blob/dev/app/packages/api/src/catalog/load/start-species.ts",
      license: "All rights reserved (PflanzenDex LICENSE)",
      retrievedAt: READ_AT,
    });
    expect(feed.requested).toEqual([]);
  });

  it("takes the German label of the Wikidata item whose taxon name is exactly the family, once per family", async () => {
    const feed = routedFeed(
      wikidataRoute(
        { Testaceae: ["Q7001"] },
        {
          Q7001: wikidataEntity("Q7001", { taxon: "Testaceae", labels: { de: "Testgewächse" } }),
        },
      ),
    );
    const families = createFamilyNames(feed, READ_AT);
    expect(await families.germanFor("Testaceae")).toMatchObject({
      value: "Testgewächse",
      feed: "wikidata",
    });
    const asked = feed.requested.length;
    expect(await families.germanFor("Testaceae")).toMatchObject({ value: "Testgewächse" });
    expect(feed.requested.length).toBe(asked);
  });

  it("gives null when no item carries the exact family name, and when the row has no family", async () => {
    const feed = routedFeed(
      wikidataRoute(
        { Testaceae: ["Q7002"] },
        { Q7002: wikidataEntity("Q7002", { taxon: "Testaceaeus", labels: { de: "Irgendwas" } }) },
      ),
    );
    const families = createFamilyNames(feed, READ_AT);
    expect(await families.germanFor("Testaceae")).toBeNull();
    expect(await families.germanFor(null)).toBeNull();
  });
});
