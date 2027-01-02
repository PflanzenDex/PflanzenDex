import { describe, expect, it } from "vitest";
import { readSeedFolder, type SeedText } from "./seed-folder.ts";
import { checkSeedFolder } from "./seed-check.ts";
import { catalogSeedsEnabled } from "./seed-mode.ts";

// US-BES-12, FR-BES-28, FR-BES-29, DM-VAR-01: the seed check refuses a folder that breaks a rule, before any write.
const TODAY = "2026-12-18";
const SEED_FOLDER = new URL("../../../seeds/catalog", import.meta.url);

const source = (name: "gbif" | "wikipedia", url: string) => ({
  source: name,
  url,
  license: "CC-BY-4.0",
  retrievedOn: "2026-12-01",
});

/** A species row as the format document writes it (every key present). */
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
  sources: { latin: source("gbif", "https://www.gbif.org/species/1") },
  ...extra,
});

/** A cultivar row: its species is the Latin name without the cultivar. */
const cultivar = (species: string, name: string, extra: Record<string, unknown> = {}) => ({
  kind: "cultivar",
  latin: `${species} '${name}'`,
  species,
  cultivar: name,
  tradeNames: [],
  german: null,
  english: null,
  familyLatin: null,
  familyGerman: null,
  synonyms: [],
  gbifAcceptedKey: null,
  sources: { latin: source("wikipedia", "https://en.wikipedia.org/wiki/Monstera") },
  ...extra,
});

const file = (name: string, rows: unknown[]): SeedText => ({
  name,
  content: JSON.stringify({ format: 1, rows }),
});

const rules = (files: SeedText[]) =>
  checkSeedFolder(files, TODAY).issues.map((i) => `${i.file}:${i.rule}`);

describe("US-BES-12 the seed check of a folder", () => {
  it("US-BES-12 a folder with sorted rows and unique keys passes", () => {
    const result = checkSeedFolder(
      [file("V001__start-list.json", [species("Aloe vera"), species("Monstera deliciosa")])],
      TODAY,
    );
    expect(result.issues).toEqual([]);
    expect(result.seeds.map((s) => s.name)).toEqual(["V001__start-list.json"]);
    expect(result.seeds[0]?.checksum).toMatch(/^[0-9a-f]{64}$/);
  });

  it("US-BES-12 the seeds come back in version order, whatever the file order", () => {
    const result = checkSeedFolder(
      [
        file("V002__second.json", [species("Monstera deliciosa")]),
        file("V001__first.json", [species("Aloe vera")]),
      ],
      TODAY,
    );
    expect(result.seeds.map((s) => s.version)).toEqual([1, 2]);
  });

  it("US-BES-12 a file name without the version or a kebab-case name fails", () => {
    expect(rules([file("start-list.json", [])])).toContain("start-list.json:name");
    expect(rules([file("V001__Start_List.json", [])])).toContain("V001__Start_List.json:name");
  });

  it("US-BES-12 two files with one version fail", () => {
    expect(rules([file("V001__a.json", []), file("V001__b.json", [])])).toContain(
      "V001__b.json:version",
    );
  });

  it("FR-BES-29 a duplicate name key in one seed file fails the check", () => {
    const issues = checkSeedFolder(
      [
        file("V001__start-list.json", [
          species("Monstera deliciosa"),
          species("Monstera deliciosa"),
        ]),
      ],
      TODAY,
    ).issues;
    expect(issues.map((i) => `${i.rule}:${i.row}`)).toContain("duplicate:2");
  });

  it("FR-BES-29 rows that are not sorted by name key fail the check", () => {
    expect(
      rules([file("V001__start-list.json", [species("Monstera deliciosa"), species("Aloe vera")])]),
    ).toContain("V001__start-list.json:sort");
  });

  it("FR-BES-29 two species rows with one GBIF key in one file fail the check", () => {
    const rows = [
      species("Aloe vera", {
        gbifAcceptedKey: 42,
        sources: {
          latin: source("gbif", "https://www.gbif.org/species/1"),
          gbifAcceptedKey: source("gbif", "https://www.gbif.org/species/42"),
        },
      }),
      species("Aloe barbadensis", {
        gbifAcceptedKey: 42,
        sources: {
          latin: source("gbif", "https://www.gbif.org/species/2"),
          gbifAcceptedKey: source("gbif", "https://www.gbif.org/species/42"),
        },
      }),
    ];
    expect(rules([file("V001__start-list.json", rows)])).toContain(
      "V001__start-list.json:gbif-key",
    );
  });

  it("FR-BES-29 a synonym equal to the name key of another row fails the check", () => {
    const rows = [
      species("Aloe vera", {
        synonyms: ["Monstera deliciosa"],
        sources: {
          latin: source("gbif", "https://www.gbif.org/species/1"),
          synonyms: [
            { ...source("gbif", "https://www.gbif.org/species/1"), items: ["Monstera deliciosa"] },
          ],
        },
      }),
      species("Monstera deliciosa"),
    ];
    expect(rules([file("V001__start-list.json", rows)])).toContain("V001__start-list.json:synonym");
  });

  it("DM-VAR-01 a cultivar whose species is in a later file fails the check", () => {
    expect(
      rules([
        file("V001__cultivars.json", [cultivar("Monstera deliciosa", "Albo")]),
        file("V002__species.json", [species("Monstera deliciosa")]),
      ]),
    ).toContain("V001__cultivars.json:species-link");
  });

  it("DM-VAR-01 a cultivar whose species is in an earlier file passes the check", () => {
    expect(
      rules([
        file("V001__species.json", [species("Monstera deliciosa")]),
        file("V002__cultivars.json", [cultivar("Monstera deliciosa", "Albo")]),
      ]),
    ).toEqual([]);
  });

  it("DM-VAR-01 a trade name equal to a row key, or held by another cultivar, fails the check", () => {
    const clash = [
      file("V001__cultivars.json", [
        cultivar("Monstera deliciosa", "Albo", {
          tradeNames: ["Thai Constellation"],
          sources: {
            latin: source("wikipedia", "https://en.wikipedia.org/wiki/Monstera"),
            tradeNames: [
              {
                ...source("wikipedia", "https://en.wikipedia.org/wiki/Monstera"),
                items: ["Thai Constellation"],
              },
            ],
          },
        }),
        cultivar("Monstera deliciosa", "Borsigiana", {
          tradeNames: ["Thai Constellation"],
          sources: {
            latin: source("wikipedia", "https://en.wikipedia.org/wiki/Monstera"),
            tradeNames: [
              {
                ...source("wikipedia", "https://en.wikipedia.org/wiki/Monstera"),
                items: ["Thai Constellation"],
              },
            ],
          },
        }),
      ]),
      file("V002__species.json", [species("Monstera deliciosa")]),
    ];
    const found = rules(clash);
    expect(found.some((f) => f.endsWith(":trade-name"))).toBe(true);
  });
});

describe("US-BES-12 the seed switch", () => {
  it("US-BES-12 CATALOG_SEED unset or on runs the seeds; off skips them; any other value is refused", () => {
    expect(catalogSeedsEnabled(undefined)).toBe(true);
    expect(catalogSeedsEnabled("on")).toBe(true);
    expect(catalogSeedsEnabled("off")).toBe(false);
    expect(() => catalogSeedsEnabled("OFF")).toThrow(/CATALOG_SEED/);
  });
});

describe("US-BES-12 the seed folder of the repository", () => {
  // The committed folder holds the cited sources of issue 3439, read on 2026-12-31: the check day must not be before them.
  const FOLDER_DAY = "2026-12-31";

  it("US-BES-12 the committed seed files pass the check (the CI check of the seeds)", async () => {
    const files = await readSeedFolder(SEED_FOLDER.pathname);
    expect(checkSeedFolder(files, FOLDER_DAY).issues).toEqual([]);
  });
});
