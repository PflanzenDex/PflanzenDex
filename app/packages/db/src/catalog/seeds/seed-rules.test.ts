import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { parseSeedFile } from "./seed-file.ts";
import { checkRow } from "./seed-row.ts";
import { isKebab, readSeedFolder } from "./seed-folder.ts";
import { SEED_LICENSES, type SeedRow } from "./seed-types.ts";
import {
  cultivarValues,
  namesOf,
  provenanceOf,
  speciesValues,
  tradeNameSources,
} from "./seed-values.ts";

// US-BES-12, FR-BES-28, FR-BES-29, US-VAR-01: the rules of one seed row, of the file around it and of its values, each
// broken on purpose once, so that every refusal is shown with its rule name.
const TODAY = "2026-12-18";
const GBIF = "https://www.gbif.org/species/1";
const WIKI = "https://en.wikipedia.org/wiki/Monstera";

const source = (name: string, url: string, extra: Record<string, unknown> = {}) => ({
  source: name,
  url,
  license: "CC-BY-4.0",
  retrievedOn: "2026-12-01",
  ...extra,
});

/** A source of a list value: the items it states. */
const listSource = (items: string[]) => source("wikipedia", WIKI, { items });

const species = (latin: string, extra: Record<string, unknown> = {}) => ({
  kind: "species",
  latin,
  species: null,
  cultivar: null,
  tradeNames: [],
  german: null,
  english: null,
  familyLatin: null,
  familyGerman: null,
  synonyms: [],
  gbifAcceptedKey: null,
  sources: { latin: source("gbif", GBIF) },
  ...extra,
});

const cultivar = (sp: string, name: string, extra: Record<string, unknown> = {}) => ({
  kind: "cultivar",
  latin: `${sp} '${name}'`,
  species: sp,
  cultivar: name,
  tradeNames: [],
  german: null,
  english: null,
  familyLatin: null,
  familyGerman: null,
  synonyms: [],
  gbifAcceptedKey: null,
  sources: { latin: source("wikipedia", WIKI) },
  ...extra,
});

const check = (raw: unknown) => checkRow(raw, TODAY);
const rulesOf = (raw: unknown) => check(raw).problems.map((p) => p.rule);
const messagesOf = (raw: unknown) => check(raw).problems.map((p) => p.message);
const asRow = (raw: unknown) => raw as SeedRow;

describe("US-BES-12 the row rules of a seed file", () => {
  it("US-BES-12 a species row and a cultivar row that follow the format pass", () => {
    expect(check(species("Aloe vera")).problems).toEqual([]);
    expect(check(species("Aloe vera")).row).not.toBeNull();
    expect(check(cultivar("Monstera deliciosa", "Albo")).problems).toEqual([]);
  });

  it("US-BES-12 a row has exactly the keys of the format document", () => {
    expect(rulesOf({ ...species("Aloe vera"), extra: 1 })).toEqual(["row"]);
    expect(rulesOf("Aloe vera")).toEqual(["row"]);
    const missing: Record<string, unknown> = { ...species("Aloe vera") };
    delete missing.tradeNames;
    expect(rulesOf(missing)).toEqual(["row"]);
  });

  it("US-BES-12 the kind is species or cultivar", () => {
    expect(messagesOf({ ...species("Aloe vera"), kind: "tree" })).toContain(
      'kind is "species" or "cultivar"',
    );
  });

  it.each(["Aloe", "aloe vera", "Aloe vera var. x", "Aloe × vera", "Aloe 'Albo'"])(
    "US-BES-12 a species name is Genus epithet in normal form: %s is refused",
    (latin) => {
      expect(rulesOf(species(latin))).toContain("name");
    },
  );

  it("US-BES-12 a species name that is not text is refused", () => {
    expect(rulesOf({ ...species("Aloe vera"), latin: 42 })).toContain("name");
  });

  it("US-BES-12 a species row has no cultivar, no species and no trade names", () => {
    expect(rulesOf(species("Aloe vera", { species: "Aloe" }))).toContain("row");
    expect(rulesOf(species("Aloe vera", { cultivar: "Albo" }))).toContain("row");
    expect(rulesOf(species("Aloe vera", { tradeNames: ["Aloe Gel"] }))).toContain("row");
    expect(rulesOf(species("Aloe vera", { tradeNames: "Aloe Gel" }))).toContain("row");
  });

  it("US-BES-12 synonyms are species names in normal form, listed once and not the Latin name", () => {
    expect(messagesOf(species("Aloe vera", { synonyms: ["Aloe"] }))).toContain(
      "synonyms are species names in normal form",
    );
    expect(messagesOf(species("Aloe vera", { synonyms: "Aloe barbadensis" }))).toContain(
      "synonyms are species names in normal form",
    );
    expect(
      rulesOf(species("Aloe vera", { synonyms: ["Aloe barbadensis", "Aloe barbadensis"] })),
    ).toContain("synonym");
    expect(rulesOf(species("Aloe vera", { synonyms: ["Aloe vera"] }))).toContain("synonym");
  });

  it("US-VAR-01 a cultivar row names a species in normal form and a quoted cultivar", () => {
    expect(messagesOf(cultivar("aloe", "Albo"))).toContain(
      "species is the Latin name of a species row in normal form",
    );
    expect(rulesOf(cultivar("Aloe vera", "Al'bo"))).toContain("name");
    expect(rulesOf(cultivar("Aloe vera", "A".repeat(61)))).toContain("name");
    expect(rulesOf(cultivar("Aloe vera", "Al  bo"))).toContain("name");
    expect(rulesOf(cultivar("Aloe vera", " Albo"))).toContain("name");
    expect(messagesOf({ ...cultivar("Aloe vera", "Albo"), latin: "Aloe vera Albo" })).toContain(
      "latin is species, a space, a straight quote, the cultivar and a straight quote",
    );
    expect(rulesOf({ ...cultivar("Aloe vera", "Albo"), species: 5 })).toContain("name");
  });

  it("US-VAR-01 a cultivar without species is written Genus 'Cultivar' and names no species (owner decision 2026-12-31)", () => {
    const hybrid = { ...cultivar("Philodendron", "Pink Princess"), species: null };
    expect(check(hybrid).problems).toEqual([]);
    expect(messagesOf({ ...hybrid, latin: "Philodendron erubescens 'Pink Princess'" })).toContain(
      "latin is species, a space, a straight quote, the cultivar and a straight quote",
    );
    expect(rulesOf({ ...hybrid, latin: "philodendron 'Pink Princess'" })).toContain("name");
    expect(messagesOf({ ...hybrid, latin: "philodendron 'Pink Princess'" })).toContain(
      "the genus of a cultivar without species is one capitalised word",
    );
    expect(rulesOf({ ...hybrid, species: 5 })).toContain("name");
  });

  it("US-VAR-01 a cultivar row has no family, no GBIF key of its own and no synonyms", () => {
    expect(rulesOf(cultivar("Monstera deliciosa", "Albo", { familyLatin: "Araceae" }))).toContain(
      "row",
    );
    expect(rulesOf(cultivar("Monstera deliciosa", "Albo", { gbifAcceptedKey: 5 }))).toContain(
      "row",
    );
    expect(
      rulesOf(cultivar("Monstera deliciosa", "Albo", { synonyms: ["Monstera deliciosa"] })),
    ).toContain("row");
    expect(rulesOf(cultivar("Monstera deliciosa", "Albo", { synonyms: "x" }))).toContain("row");
  });

  it("US-VAR-01 trade names are a list of names, each listed once by its name key", () => {
    expect(messagesOf(cultivar("Monstera deliciosa", "Albo", { tradeNames: [""] }))).toContain(
      "tradeNames is a list of 1 to 160 characters per name",
    );
    expect(
      rulesOf(cultivar("Monstera deliciosa", "Albo", { tradeNames: ["Albo Gold", "albo gold"] })),
    ).toContain("trade-name");
    expect(rulesOf(cultivar("Monstera deliciosa", "Albo", { tradeNames: ["'''"] }))).toContain(
      "trade-name",
    );
  });

  it("US-VAR-01 a cultivar with a trade name and its list source passes", () => {
    const raw = cultivar("Monstera deliciosa", "Albo", {
      tradeNames: ["Albo Gold"],
      sources: { latin: source("wikipedia", WIKI), tradeNames: [listSource(["Albo Gold"])] },
    });
    expect(check(raw).problems).toEqual([]);
  });

  it.each([5, "x".repeat(121)])(
    "US-BES-12 a German name is null or 1 to 120 characters: %s is refused",
    (german) => {
      expect(rulesOf(species("Aloe vera", { german }))).toContain("value");
    },
  );

  it.each([-1, 1.5])(
    "US-BES-12 the GBIF key is null or a positive integer: %s is refused",
    (key) => {
      expect(rulesOf(species("Aloe vera", { gbifAcceptedKey: key }))).toContain("value");
    },
  );

  it("US-BES-12 a family name of an empty text is refused", () => {
    expect(rulesOf(species("Aloe vera", { familyLatin: "" }))).toContain("value");
  });
});

describe("US-BES-12 the source rules of a seed row", () => {
  it("US-BES-12 the sources are an object", () => {
    expect(messagesOf({ ...species("Aloe vera"), sources: "x" })).toContain("sources is an object");
  });

  it("US-BES-12 a set value needs its source and an unset value has none", () => {
    expect(messagesOf(species("Aloe vera", { german: "Aloe" }))).toContain(
      "german: a set value needs its source",
    );
    expect(
      messagesOf(
        species("Aloe vera", {
          sources: { latin: source("gbif", GBIF), german: source("wikipedia", WIKI) },
        }),
      ),
    ).toContain("german: a value that is not set has no source");
  });

  it("US-BES-12 a source has exactly the four keys", () => {
    const raw = species("Aloe vera", {
      sources: { latin: { ...source("gbif", GBIF), extra: 1 } },
    });
    expect(messagesOf(raw)).toContain(
      "latin: a source has the keys source, url, license, retrievedOn and no other",
    );
  });

  it("US-BES-12 a source is gbif, wikidata or wikipedia, on a host of that source", () => {
    expect(
      messagesOf(
        species("Aloe vera", { sources: { latin: { ...source("gbif", GBIF), source: "google" } } }),
      ),
    ).toContain("latin: source is gbif, wikidata or wikipedia");
    expect(
      messagesOf(
        species("Aloe vera", {
          sources: { latin: source("gbif", "https://example.com/species/1") },
        }),
      ),
    ).toContain("latin: url is an https link on a host of gbif");
  });

  it("US-BES-12 a source has a license from the list", () => {
    expect(
      messagesOf(
        species("Aloe vera", { sources: { latin: { ...source("gbif", GBIF), license: "MIT" } } }),
      ),
    ).toContain("latin: license is one of " + SEED_LICENSES.join(", "));
  });

  it.each(["2026-02-30", "2026-12-19", "2026-1-01", "2026-13-01", 20261201])(
    "US-BES-12 retrievedOn is an existing day not after the check: %s is refused",
    (retrievedOn) => {
      const raw = species("Aloe vera", {
        sources: { latin: { ...source("gbif", GBIF), retrievedOn } },
      });
      expect(messagesOf(raw)).toContain("latin: retrievedOn is a day not after the check");
    },
  );

  it.each([
    5,
    "not a url",
    "http://www.gbif.org/species/1",
    "https://user:pw@www.gbif.org/species/1",
    `${GBIF}${"a".repeat(2000)}`,
  ])(
    "US-BES-12 a source link is an https link without user name on the host of its source: %s is refused",
    (url) => {
      const raw = species("Aloe vera", { sources: { latin: source("gbif", url as string) } });
      expect(messagesOf(raw)).toContain("latin: url is an https link on a host of gbif");
    },
  );

  it("US-BES-12 a list value needs an array of sources with items", () => {
    const base = (sources: unknown) =>
      cultivar("Monstera deliciosa", "Albo", {
        tradeNames: ["Albo Gold"],
        sources: { latin: source("wikipedia", WIKI), tradeNames: sources },
      });
    expect(messagesOf(base(source("wikipedia", WIKI, { items: ["Albo Gold"] })))).toContain(
      "tradeNames: a list value needs an array of sources",
    );
    expect(messagesOf(base([]))).toContain("tradeNames: a list value needs an array of sources");
    expect(messagesOf(base([source("wikipedia", WIKI)]))).toContain(
      "tradeNames: a source has the keys source, url, license, retrievedOn, items and no other",
    );
    expect(messagesOf(base([listSource([])]))).toContain(
      "tradeNames: items is a non-empty list of names",
    );
    expect(messagesOf(base([listSource([""])]))).toContain(
      "tradeNames: items is a non-empty list of names",
    );
  });

  it("US-BES-12 every item of a list value is in its list and has one source", () => {
    const withItems = (items: string[], sourceItems: string[]) =>
      cultivar("Monstera deliciosa", "Albo", {
        tradeNames: items,
        sources: { latin: source("wikipedia", WIKI), tradeNames: [listSource(sourceItems)] },
      });
    expect(messagesOf(withItems(["Albo Gold"], ["Albo Gold", "Other"]))).toContain(
      'tradeNames: item "Other" is not in the list',
    );
    expect(messagesOf(withItems(["Albo Gold", "Second"], ["Albo Gold"]))).toContain(
      'tradeNames: item "Second" has no source',
    );
  });
});

describe("US-BES-12 the rules of one seed file", () => {
  it("US-BES-12 a file is one JSON object with format and rows", () => {
    const issue = (content: string) => parseSeedFile("V001__x.json", content, TODAY).issues[0];
    expect(issue("﻿{}")?.message).toContain("byte order mark");
    expect(issue("{")?.message).toContain("not one JSON object");
    expect(issue("[]")?.message).toContain("top-level value is an object");
    expect(issue("null")?.message).toContain("top-level value is an object");
    expect(issue('{"format":1}')?.message).toContain("format and rows and no other");
    expect(issue('{"format":2,"rows":[]}')?.rule).toBe("format");
    expect(issue('{"format":1,"rows":{}}')?.message).toContain("rows is an array");
  });

  it("US-BES-12 a row that breaks a rule is reported by its number, the others still load", () => {
    const content = JSON.stringify({ format: 1, rows: [species("Aloe vera"), { kind: "x" }] });
    const parsed = parseSeedFile("V001__x.json", content, TODAY);
    expect(parsed.rows.map((r) => r.latin)).toEqual(["Aloe vera"]);
    expect(parsed.issues.map((i) => [i.row, i.rule])).toEqual([[2, "row"]]);
  });

  it.each([
    ["aloe", true],
    ["start-list", true],
    ["v2-x", true],
    ["", false],
    ["a--b", false],
    ["-a", false],
    ["a-", false],
    ["A", false],
  ])("US-BES-12 a name part is kebab-case: %j is %s", (name, ok) => {
    expect(isKebab(name)).toBe(ok);
  });
});

describe("US-BES-12 the seed folder reads every entry in name order", () => {
  const dir = mkdtempSync(join(tmpdir(), "catseeds-rules-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("US-BES-12 a subfolder of the seed folder has no content and sorts with the files", async () => {
    writeFileSync(join(dir, "b.json"), "{}");
    writeFileSync(join(dir, "a.json"), "{}");
    mkdirSync(join(dir, "sub"));
    const entries = await readSeedFolder(dir);
    expect(entries.map((e) => [e.name, e.content === null])).toEqual([
      ["a.json", false],
      ["b.json", false],
      ["sub", true],
    ]);
  });
});

describe("US-BES-12 the values and provenance of a created entry", () => {
  it("US-BES-12 a species row without a parsable name is not an entry", () => {
    expect(() => speciesValues("id", asRow({ latin: "" }), "catalog seed x")).toThrow(
      "not a species name: ",
    );
  });

  it("US-VAR-01 a cultivar row without a parsable species name is not an entry", () => {
    const row = asRow({ latin: " 'Albo'", species: "", cultivar: "Albo" });
    expect(() => cultivarValues("id", "parent", row, "catalog seed x")).toThrow(
      "not a species name: ",
    );
    // A cultivar without a species (null) is no error here: it has its genus and no parent (owner decision 2026-12-31).
    const hybrid = cultivarValues(
      "id",
      null,
      asRow({ latin: "Philodendron 'Albo'", species: null, cultivar: "Albo" }),
      "s",
    );
    expect(hybrid).toMatchObject({ genus: "Philodendron", epithet: null, parent: null });
  });

  it("US-BES-12 the provenance has one row per value that is set and has its source", () => {
    const raw = species("Aloe vera", {
      german: "Echte Aloe",
      gbifAcceptedKey: 10796900,
      synonyms: ["Aloe barbadensis"],
      sources: {
        latin: source("gbif", GBIF),
        german: source("wikipedia", WIKI),
        gbifAcceptedKey: source("gbif", GBIF),
        synonyms: [listSource(["Aloe barbadensis"])],
      },
    });
    const row = check(raw).row;
    expect(row).not.toBeNull();
    const fields = provenanceOf("id", asRow(row)).map((p) => [p.field, p.value]);
    expect(fields).toEqual([
      ["latin_name", "Aloe vera"],
      ["german_name", "Echte Aloe"],
      ["gbif_accepted_key", "10796900"],
      ["synonyms", "Aloe barbadensis"],
    ]);
  });

  it("US-BES-12 a value without a source row gives no provenance row", () => {
    const raw = asRow({ ...species("Aloe vera", { german: "Echte Aloe" }), sources: {} });
    expect(provenanceOf("id", raw)).toEqual([]);
  });

  it("US-BES-12 the names of a created entry are its Latin, German and English names and its synonyms", () => {
    const raw = species("Aloe vera", {
      german: "Echte Aloe",
      english: "Aloe",
      synonyms: ["Aloe barbadensis"],
      sources: {
        latin: source("gbif", GBIF),
        german: source("wikipedia", WIKI),
        english: source("wikipedia", WIKI),
        synonyms: [listSource(["Aloe barbadensis"])],
      },
    });
    expect(namesOf(asRow(raw)).map((n) => n.field)).toEqual([
      "latin",
      "german",
      "english",
      "synonym",
    ]);
    expect(namesOf(asRow(species("Aloe vera"))).map((n) => n.field)).toEqual(["latin"]);
  });
});

// FR-BES-29, US-VAR-01 (issue 3439): a cultivar may cite the cited kinds (ADR 0026), with the license facts-only.
const UNI = "https://plants.ces.ncsu.edu/plants/chlorophytum-comosum/";
const TRIO = "https://plants.ces.ncsu.edu/plants/stromanthe-thalia/";
const SHOP = "https://shop.example/tristar";
const FACTS = "facts-only";
const E25_TEXT = "gbif, wikidata or wikipedia";
const CULTIVAR_TEXT = "gbif, wikidata, wikipedia, patent, register, garden, university or society";

/** A cited source (FR-BES-29): its license is facts-only. */
const cited = (name: string, url: string, extra: Record<string, unknown> = {}) =>
  source(name, url, { license: FACTS, ...extra });

describe("FR-BES-29 the cited sources of a cultivar row", () => {
  it("US-VAR-01 a cultivar may cite a university page for its name with facts-only", () => {
    const raw = cultivar("Chlorophytum comosum", "Variegatum", {
      sources: { latin: cited("university", UNI) },
    });
    expect(check(raw).problems).toEqual([]);
  });

  it("FR-BES-29 the cited kinds are refused in a species row, which has E-25 sources only", () => {
    const raw = species("Chlorophytum comosum", { sources: { latin: cited("university", UNI) } });
    expect(messagesOf(raw)).toContain(`latin: source is ${E25_TEXT}`);
  });

  it("FR-BES-29 shop is a source of a trade name only, never of a value of the cultivar", () => {
    const latin = cultivar("Stromanthe thalia", "Triostar", {
      sources: { latin: cited("shop", SHOP) },
    });
    expect(messagesOf(latin)).toEqual([`latin: source is ${CULTIVAR_TEXT}`]);
    const trade = cultivar("Stromanthe thalia", "Triostar", {
      tradeNames: ["Tristar"],
      sources: {
        latin: source("wikipedia", WIKI),
        tradeNames: [cited("shop", SHOP, { items: ["Tristar"] })],
      },
    });
    expect(messagesOf(trade)).toEqual(["tradeNames: url is an https link on a host of shop"]);
  });

  it("FR-BES-29 facts-only is the license of a cited kind and of no E-25 source", () => {
    const wikiFacts = cultivar("Monstera deliciosa", "Albo", {
      sources: { latin: source("wikipedia", WIKI, { license: FACTS }) },
    });
    expect(messagesOf(wikiFacts)).toEqual([`latin: license is one of ${SEED_LICENSES.join(", ")}`]);
    const uniCc = cultivar("Chlorophytum comosum", "Variegatum", {
      sources: { latin: cited("university", UNI, { license: "CC-BY-4.0" }) },
    });
    expect(messagesOf(uniCc)).toEqual(["latin: license is facts-only"]);
  });

  it("FR-BES-29 a cited source is refused on a host that is not on its allowlist", () => {
    const patent = cultivar("Monstera deliciosa", "Albo", {
      sources: { latin: cited("patent", "https://patents.google.com/patent/USPP1") },
    });
    expect(messagesOf(patent)).toEqual(["latin: url is an https link on a host of patent"]);
    const uniWiki = cultivar("Chlorophytum comosum", "Variegatum", {
      sources: { latin: cited("university", WIKI) },
    });
    expect(messagesOf(uniWiki)).toEqual(["latin: url is an https link on a host of university"]);
  });

  it("US-VAR-01 a cultivar trade name with its university source passes", () => {
    const raw = cultivar("Stromanthe thalia", "Triostar", {
      tradeNames: ["Tristar"],
      sources: {
        latin: source("wikipedia", WIKI),
        tradeNames: [cited("university", TRIO, { items: ["Tristar"] })],
      },
    });
    expect(check(raw).problems).toEqual([]);
  });
});

describe("FR-BES-29 the source of each trade name and the trade-name provenance", () => {
  const trioRow = (tradeSources: unknown[], tradeNames = ["Tristar", "Mass Cane"]) =>
    asRow(
      cultivar("Stromanthe thalia", "Triostar", {
        tradeNames,
        sources: { latin: source("wikipedia", WIKI), tradeNames: tradeSources },
      }),
    );
  const tradeRows = (row: SeedRow) =>
    provenanceOf("id", row).filter((p) => p.field === "trade_names");

  it("FR-BES-29 each trade name keeps the source that states it, a non-shop source first", () => {
    const row = trioRow([
      cited("shop", SHOP, { items: ["Tristar"] }),
      cited("university", TRIO, { items: ["Tristar", "Mass Cane"] }),
      source("wikipedia", WIKI, { items: ["Tristar"] }),
    ]);
    const pairs = tradeNameSources(row).map((n) => [n.name, n.source?.source]);
    expect(pairs).toEqual([
      ["Tristar", "university"],
      ["Mass Cane", "university"],
    ]);
  });

  it("FR-BES-29 the trade names cite one source only when one source states all of them", () => {
    const [one] = tradeRows(
      trioRow([cited("university", TRIO, { items: ["Tristar", "Mass Cane"] })]),
    );
    expect(one).toMatchObject({
      origin: "source",
      value: "Tristar; Mass Cane",
      source: { source: "university" },
    });
    const [two] = tradeRows(
      trioRow([
        cited("university", TRIO, { items: ["Tristar"] }),
        source("wikipedia", WIKI, { items: ["Mass Cane"] }),
      ]),
    );
    expect(two).toMatchObject({ origin: "operator", value: "Tristar; Mass Cane", source: null });
  });
});
