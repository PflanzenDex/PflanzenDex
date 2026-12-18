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
  commonNamesDe: [],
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
  it("takes the German label of the Wikidata item whose taxon name is exactly the family, once per family (P-08)", async () => {
    const feed = routedFeed(
      wikidataRoute(
        { Testaceae: ["Q7001"] },
        {
          Q7001: wikidataEntity("Q7001", { taxon: "Testaceae", labels: { de: "Testgewächse" } }),
        },
      ),
    );
    const families = createFamilyNames(feed);
    expect(await families.germanFor("Testaceae")).toEqual({
      value: "Testgewächse",
      feed: "wikidata",
      url: "https://www.wikidata.org/wiki/Q7001",
      license: "CC0-1.0",
      retrievedAt: FAKE_RETRIEVED_AT,
    });
    const asked = feed.requested.length;
    expect(await families.germanFor("Testaceae")).toMatchObject({ value: "Testgewächse" });
    expect(feed.requested.length).toBe(asked);
  });

  it("takes the German taxon common name (P1843) when the family item has no German label (US-POK-02, P-08)", async () => {
    const feed = routedFeed(
      wikidataRoute(
        { Testaceae: ["Q7003"] },
        {
          Q7003: wikidataEntity("Q7003", {
            taxon: "Testaceae",
            labels: { en: "Test family" },
            commonDe: ["Testgewächse"],
          }),
        },
      ),
    );
    expect(await createFamilyNames(feed).germanFor("Testaceae")).toMatchObject({
      value: "Testgewächse",
      feed: "wikidata",
      license: "CC0-1.0",
    });
  });

  it("takes the German article title of the family item when no Wikidata German name exists, cited with its URL and licence (US-POK-02, P-08)", async () => {
    const feed = routedFeed(
      wikidataRoute(
        { Testaceae: ["Q7004"] },
        {
          Q7004: wikidataEntity("Q7004", {
            taxon: "Testaceae",
            sitelinks: { dewiki: "Testgewächse" },
          }),
        },
      ),
    );
    expect(await createFamilyNames(feed).germanFor("Testaceae")).toEqual({
      value: "Testgewächse",
      feed: "wikipedia",
      url: "https://de.wikipedia.org/wiki/Testgew%C3%A4chse",
      license: "CC-BY-SA-4.0",
      retrievedAt: FAKE_RETRIEVED_AT,
    });
  });

  it("prefers a Wikidata German name of any matching item over a German article title (P-08)", async () => {
    const feed = routedFeed(
      wikidataRoute(
        { Testaceae: ["Q7005", "Q7006"] },
        {
          Q7005: wikidataEntity("Q7005", { taxon: "Testaceae", sitelinks: { dewiki: "Artikel" } }),
          Q7006: wikidataEntity("Q7006", { taxon: "Testaceae", labels: { de: "Testgewächse" } }),
        },
      ),
    );
    expect(await createFamilyNames(feed).germanFor("Testaceae")).toMatchObject({
      value: "Testgewächse",
      feed: "wikidata",
    });
  });

  it("gives null when no open source names the family in German, and when the row has no family (P-08)", async () => {
    const feed = routedFeed(
      wikidataRoute(
        { Testaceae: ["Q7002"] },
        { Q7002: wikidataEntity("Q7002", { taxon: "Testaceaeus", labels: { de: "Irgendwas" } }) },
      ),
    );
    const families = createFamilyNames(feed);
    expect(await families.germanFor("Testaceae")).toBeNull();
    expect(await families.germanFor(null)).toBeNull();
  });
});
