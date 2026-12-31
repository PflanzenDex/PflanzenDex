import { describe, expect, it } from "vitest";
import { checkSeedFolder } from "../seed-check.ts";
import type { SeedText } from "../seed-folder.ts";

// US-BES-12, FR-BES-30 (catalog-seed-format.md, "Care seeds"): the check refuses a care seed file that breaks a rule and
// names the file, the row and the rule. The check runs over the same folder as the V seeds.
const TODAY = "2026-12-18";
const WIKI = "https://en.wikipedia.org/wiki/Monstera_deliciosa";

const src = (source: "gbif" | "wikipedia" | "wikidata", url: string) => ({
  source,
  url,
  license: "CC-BY-SA-4.0",
  retrievedOn: "2026-12-01",
});

/** A care row; its sources are one per value unless the test passes its own. */
const care = (
  latin: string,
  values: Record<string, unknown>,
  sources?: Record<string, unknown>,
) => ({
  latin,
  values,
  sources:
    sources ?? Object.fromEntries(Object.keys(values).map((k) => [k, src("wikipedia", WIKI)])),
});

const careFile = (name: string, rows: unknown[], top?: Record<string, unknown>): SeedText => ({
  name,
  content: JSON.stringify(top ?? { format: 1, kind: "care", rows }),
});

/** The rules that the check reports for one care file, in order. */
const rulesOf = (files: SeedText[]): string[] =>
  checkSeedFolder(files, TODAY).issues.map((i) => i.rule);

describe("US-BES-12 FR-BES-30 care seed check", () => {
  it("FR-BES-30 a care file with a sourced difficulty passes and comes back with its rows and checksum", () => {
    const folder = checkSeedFolder(
      [careFile("C001__most-kept-40.json", [care("Monstera deliciosa", { difficulty: 1 })])],
      TODAY,
    );
    expect(folder.issues).toEqual([]);
    expect(folder.care.map((s) => [s.name, s.version, s.rows.length])).toEqual([
      ["C001__most-kept-40.json", 1, 1],
    ]);
    expect(folder.care[0]?.checksum).toMatch(/^[0-9a-f]{64}$/u);
    expect(folder.seeds).toEqual([]);
  });

  it("FR-BES-30 a care file is named C<nnn>__<kebab-name>.json; any other name is refused", () => {
    expect(rulesOf([careFile("C1__most-kept.json", [])])).toEqual(["name"]);
    expect(rulesOf([careFile("C001__Most_Kept.json", [])])).toEqual(["name"]);
  });

  it("FR-BES-30 the top-level object has the keys format, kind and rows and no other, kind is care", () => {
    expect(rulesOf([careFile("C001__a.json", [], { format: 1, rows: [] })])).toEqual(["format"]);
    expect(rulesOf([careFile("C001__a.json", [], { format: 1, kind: "seed", rows: [] })])).toEqual([
      "format",
    ]);
    expect(
      rulesOf([careFile("C001__a.json", [], { format: 1, kind: "care", rows: [], extra: 1 })]),
    ).toEqual(["format"]);
  });

  it("FR-BES-30 a row has the keys latin, values and sources and no other, and sets at least one value", () => {
    const extra = { ...care("Monstera deliciosa", { difficulty: 1 }), note: "x" };
    expect(rulesOf([careFile("C001__a.json", [extra])])).toEqual(["row"]);
    expect(rulesOf([careFile("C001__a.json", [care("Monstera deliciosa", {}, {})])])).toEqual([
      "row",
    ]);
  });

  it("FR-BES-30 the rows are sorted by the name key of latin", () => {
    const rules = rulesOf([
      careFile("C001__a.json", [
        care("Monstera deliciosa", { difficulty: 1 }),
        care("Aloe vera", { difficulty: 1 }),
      ]),
    ]);
    expect(rules).toEqual(["sort"]);
  });

  it("FR-BES-30 no two rows of a care file have the same name key", () => {
    const rules = rulesOf([
      careFile("C001__a.json", [
        care("Monstera deliciosa 'Albo'", { difficulty: 1 }),
        care("Monstera deliciosa 'albo'", { difficulty: 2 }),
      ]),
    ]);
    expect(rules).toEqual(["duplicate"]);
  });

  it("FR-BES-30 each key of values has a source and each source has a value: a value without a source is refused", () => {
    const rules = rulesOf([
      careFile("C001__a.json", [care("Monstera deliciosa", { difficulty: 1 }, {})]),
    ]);
    expect(rules).toEqual(["source"]);
  });

  it("FR-BES-30 a source without a value is refused", () => {
    const row = care(
      "Monstera deliciosa",
      { difficulty: 1 },
      {
        difficulty: src("wikipedia", WIKI),
        substrate: src("wikipedia", WIKI),
      },
    );
    expect(rulesOf([careFile("C001__a.json", [row])])).toEqual(["source"]);
  });

  it("FR-BES-30 a light key (zone, level or lux) is refused in values", () => {
    for (const key of ["lightZone", "lightLevel", "lightDemandLux"]) {
      const row = care("Monstera deliciosa", { difficulty: 1, [key]: 2 });
      expect(rulesOf([careFile("C001__a.json", [row])]), key).toEqual(["light"]);
    }
  });

  it("FR-BES-30 difficulty is the integer 1, 2 or 3 and nothing else", () => {
    expect(
      rulesOf([careFile("C001__a.json", [care("Monstera deliciosa", { difficulty: 2 })])]),
    ).toEqual([]);
    for (const bad of [0, 4, 1.5, "2"]) {
      const row = care("Monstera deliciosa", { difficulty: bad });
      expect(rulesOf([careFile("C001__a.json", [row])]), String(bad)).toEqual(["value"]);
    }
  });

  it("FR-BES-30 a watering hint and a substrate are 1 to 200 characters with no outer space", () => {
    for (const key of ["wateringHint", "substrate"]) {
      expect(
        rulesOf([careFile("C001__a.json", [care("Monstera deliciosa", { [key]: "Let it dry" })])]),
        key,
      ).toEqual([]);
      for (const bad of ["", "x".repeat(201), " padded "]) {
        const row = care("Monstera deliciosa", { [key]: bad });
        expect(rulesOf([careFile("C001__a.json", [row])]), `${key} ${bad.length}`).toEqual([
          "value",
        ]);
      }
    }
  });

  it("FR-BES-30 a dormancy has from and until in the form MM-DD, both keys, and a day that exists", () => {
    const ok = { from: "11-01", until: "02-28" };
    expect(
      rulesOf([careFile("C001__a.json", [care("Monstera deliciosa", { dormancy: ok })])]),
    ).toEqual([]);
    const bad: unknown[] = [
      { from: "11-01" },
      { from: "11-01", until: "02-28", extra: true },
      { from: "2026-11-01", until: "02-28" },
      { from: "02-30", until: "03-01" },
      { from: "13-01", until: "02-28" },
      { from: "11-01", until: "04-31" },
    ];
    for (const value of bad) {
      const row = care("Monstera deliciosa", { dormancy: value });
      expect(rulesOf([careFile("C001__a.json", [row])]), JSON.stringify(value)).toEqual(["value"]);
    }
  });

  it("FR-BES-30 a source names one of gbif, wikidata and wikipedia with a host of that source", () => {
    const wrongHost = care(
      "Monstera deliciosa",
      { difficulty: 1 },
      {
        difficulty: src("gbif", WIKI),
      },
    );
    expect(rulesOf([careFile("C001__a.json", [wrongHost])])).toEqual(["source"]);
    const unknownSource = care(
      "Monstera deliciosa",
      { difficulty: 1 },
      {
        difficulty: { ...src("wikipedia", WIKI), source: "blog" },
      },
    );
    expect(rulesOf([careFile("C001__a.json", [unknownSource])])).toEqual(["source"]);
  });

  it("FR-BES-29 a care source stays E-25: a cited kind with facts-only is refused in a care row", () => {
    const citedKind = care(
      "Monstera deliciosa",
      { difficulty: 1 },
      {
        difficulty: {
          ...src("wikipedia", WIKI),
          source: "university",
          url: "https://plants.ces.ncsu.edu/plants/monstera/",
          license: "facts-only",
        },
      },
    );
    const messages = checkSeedFolder([careFile("C001__a.json", [citedKind])], TODAY).issues.map(
      (i) => i.message,
    );
    expect(messages).toContain("difficulty: source is gbif, wikidata or wikipedia");
  });

  it("FR-BES-30 latin is a Latin name in normal form: a species or a cultivar, not a lower-case text", () => {
    expect(
      rulesOf([careFile("C001__a.json", [care("monstera deliciosa", { difficulty: 1 })])]),
    ).toEqual(["name"]);
    const cultivar = care("Monstera deliciosa 'Albo'", { difficulty: 1 });
    expect(rulesOf([careFile("C001__a.json", [cultivar])])).toEqual([]);
  });

  it("FR-BES-30 latin names one species or one cultivar: a genus alone is refused with a name problem", () => {
    // A genus alone matches no entry at apply; a cultivar of a genus alone names no species either.
    for (const latin of ["Monstera", "Monstera 'Albo'"]) {
      const row = care(latin, { difficulty: 1 });
      expect(rulesOf([careFile("C001__a.json", [row])]), latin).toEqual(["name"]);
    }
  });
});
