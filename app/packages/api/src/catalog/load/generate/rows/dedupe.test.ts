// US-BES-12: one row per identity. Names that GBIF folds into one accepted name are one row, and a species the start list
// already holds is a duplicate of the start list, not a second row. US-VAR-01/02: a cultivar is linked to its species by
// the GBIF key and is written only when that species is in the output or in the start list; any other cultivar is recorded.
import { describe, expect, it } from "vitest";
import type { Candidate } from "../collect/collect.ts";
import { nameKey, readName } from "../identity.ts";
import type { NameParts } from "../identity.ts";
import type { CultivarRow } from "../resolve/cultivars.ts";
import type { GbifRecord, Matched } from "../resolve/match.ts";
import type { RowNames } from "../resolve/names.ts";
import { dedupe, startKeys } from "./dedupe.ts";
import type { Enriched } from "./row-types.ts";

const RETRIEVED = "2026-12-18T10:00:00.000Z";
const NO_NAMES: RowNames = { de: null, en: null, familyDe: null };
const EMPTY_START = startKeys([], []);

const partsOf = (text: string): NameParts => {
  const reading = readName(text);
  if (reading.kind !== "name") throw new Error(`not a species name: ${text}`);
  return reading.parts;
};

const gbifRecord = (key: number, canonical: string): GbifRecord => ({
  key,
  canonicalName: canonical,
  rank: "SPECIES",
  kingdom: "Plantae",
  family: "Araceae",
  status: "ACCEPTED",
  matchType: "EXACT",
  confidence: 100,
  acceptedKey: null,
});

/** A matched species: the candidate name as its source gives it, the accepted name and key as GBIF gives them. */
function matched(candidate: string, accepted: string, key: number): Matched {
  const c: Candidate = { name: candidate, wikidataId: null, refs: [], listedBy: [] };
  return {
    candidate: c,
    parts: partsOf(accepted),
    gbif: gbifRecord(key, accepted),
    sources: [{ url: `https://api.gbif.org/v1/species/${key}`, retrievedAt: RETRIEVED }],
  };
}

const enriched = (m: Matched): Enriched => ({ matched: m, names: NO_NAMES });

function cultivar(name: string, speciesKey: number): CultivarRow {
  return {
    name,
    parts: partsOf(name),
    speciesKey,
    wikidataId: "Q6001",
    de: null,
    en: null,
    sources: [
      {
        value: name,
        feed: "wikidata",
        url: "https://www.wikidata.org/wiki/Q6001",
        license: "CC0-1.0",
        retrievedAt: RETRIEVED,
      },
    ],
    marker: "Albo",
    link: "wikidata",
  };
}

describe("US-BES-12 folds of one species", () => {
  it("cites a GBIF value under the backbone licence CC-BY-4.0, not without a licence (US-BES-12, P-08)", () => {
    const out = dedupe({
      species: [enriched(matched("Monstera deliciosa", "Monstera deliciosa", 2868241))],
      cultivars: [],
      start: EMPTY_START,
    });
    expect(out.species[0]?.sources).toContainEqual(
      expect.objectContaining({ feed: "gbif", license: "CC-BY-4.0" }),
    );
  });

  it("folds the names GBIF accepts as one species into one row, and keeps the synonym (US-BES-12)", () => {
    const out = dedupe({
      species: [
        enriched(matched("Sansevieria trifasciata", "Dracaena trifasciata", 11041822)),
        enriched(matched("Dracaena trifasciata", "Dracaena trifasciata", 11041822)),
      ],
      cultivars: [],
      start: EMPTY_START,
    });
    expect(out.species.map((s) => s.name)).toEqual(["Dracaena trifasciata"]);
    expect(out.species[0]?.synonyms).toEqual(["Sansevieria trifasciata"]);
    expect(out.folded).toEqual([
      {
        target: "Dracaena trifasciata",
        folded: "Sansevieria trifasciata",
        reason: "same-gbif-key",
      },
    ]);
  });

  it("folds a second GBIF key with the same name key, so the name is written once (US-BES-12)", () => {
    const out = dedupe({
      species: [
        enriched(matched("Monstera deliciosa", "Monstera deliciosa", 2868241)),
        enriched(matched("Monstera deliciosa", "Monstera deliciosa", 3000001)),
      ],
      cultivars: [],
      start: EMPTY_START,
    });
    expect(out.species).toHaveLength(1);
    expect(out.folded).toEqual([
      { target: "Monstera deliciosa", folded: "Monstera deliciosa", reason: "same-name-key" },
    ]);
  });
});

describe("US-BES-12 duplicates of the start list", () => {
  it("a species whose GBIF key the start list holds is a duplicate of the start list, not a row (US-BES-12)", () => {
    const out = dedupe({
      species: [enriched(matched("Monstera deliciosa", "Monstera deliciosa", 2868241))],
      cultivars: [],
      start: startKeys([], [2868241]),
    });
    expect(out.species).toEqual([]);
    expect(out.duplicatesOfStart).toEqual([
      {
        name: "Monstera deliciosa",
        gbifKey: 2868241,
        candidates: ["Monstera deliciosa"],
        via: "gbif-key",
      },
    ]);
  });

  it("a species whose name key the start list holds is a duplicate via the name key (US-BES-12)", () => {
    const out = dedupe({
      species: [enriched(matched("Monstera deliciosa", "Monstera deliciosa", 3000001))],
      cultivars: [],
      start: startKeys([partsOf("Monstera deliciosa")], []),
    });
    expect(out.species).toEqual([]);
    expect(out.duplicatesOfStart).toEqual([
      expect.objectContaining({ gbifKey: 3000001, via: "name-key" }),
    ]);
  });

  it("builds the start keys from the GBIF keys and the name keys of the start list (US-BES-12)", () => {
    const keys = startKeys([partsOf("Monstera deliciosa")], [2868241]);
    expect(keys.gbifKeys.has(2868241)).toBe(true);
    expect(keys.nameKeys.has(nameKey(partsOf("Monstera deliciosa")))).toBe(true);
  });
});

describe("US-VAR-01/02 cultivars", () => {
  it("writes a cultivar linked to its species in the output by the GBIF key (US-VAR-01)", () => {
    const name = "Monstera deliciosa 'Albo Variegata'";
    const out = dedupe({
      species: [enriched(matched("Monstera deliciosa", "Monstera deliciosa", 2868241))],
      cultivars: [cultivar(name, 2868241)],
      start: EMPTY_START,
    });
    expect(out.cultivars).toEqual([
      expect.objectContaining({ name, speciesKey: 2868241, wikidataId: "Q6001" }),
    ]);
    expect(out.cultivars[0]?.nameKey).toBe(nameKey(partsOf(name)));
    expect(out.cultivars[0]?.nameKey).toContain(" cv ");
    expect(out.cultivarUnlinked).toEqual([]);
  });

  it("writes a cultivar of a species the start list holds, linked by the GBIF key (US-VAR-01)", () => {
    const out = dedupe({
      species: [],
      cultivars: [cultivar("Monstera deliciosa 'Albo Variegata'", 2868241)],
      start: startKeys([], [2868241]),
    });
    expect(out.cultivars).toHaveLength(1);
    expect(out.cultivars[0]?.speciesKey).toBe(2868241);
  });

  it("does not write a cultivar whose species is in neither the output nor the start list, and records it (US-VAR-02, P-10)", () => {
    const name = "Monstera deliciosa 'Albo Variegata'";
    const out = dedupe({
      species: [],
      cultivars: [cultivar(name, 2868241)],
      start: EMPTY_START,
    });
    expect(out.cultivars).toEqual([]);
    expect(out.cultivarUnlinked).toEqual([name]);
  });

  it("folds two cultivars with the same name key into one (US-VAR-02)", () => {
    const out = dedupe({
      species: [enriched(matched("Monstera deliciosa", "Monstera deliciosa", 2868241))],
      cultivars: [
        cultivar("Monstera deliciosa 'Albo Variegata'", 2868241),
        cultivar("Monstera deliciosa 'Albo Variegata'", 2868241),
      ],
      start: EMPTY_START,
    });
    expect(out.cultivars).toHaveLength(1);
    expect(out.cultivarFolded).toEqual([
      {
        target: "Monstera deliciosa 'Albo Variegata'",
        folded: "Monstera deliciosa 'Albo Variegata'",
        reason: "same-name-key",
      },
    ]);
  });
});

describe("US-BES-12 identity of the output", () => {
  it("gives no two rows the same name key or the same GBIF key (US-BES-12)", () => {
    const out = dedupe({
      species: [
        enriched(matched("Sansevieria trifasciata", "Dracaena trifasciata", 11041822)),
        enriched(matched("Dracaena trifasciata", "Dracaena trifasciata", 11041822)),
        enriched(matched("Monstera deliciosa", "Monstera deliciosa", 2868241)),
        enriched(matched("Monstera deliciosa", "Monstera deliciosa", 3000001)),
        enriched(matched("Haworthia fasciata", "Haworthia fasciata", 5100002)),
      ],
      cultivars: [],
      start: startKeys([], [5100002]),
    });
    const keys = out.species.map((s) => s.nameKey);
    const gbifKeys = out.species.map((s) => s.gbifKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(gbifKeys).size).toBe(gbifKeys.length);
    expect(out.species.map((s) => s.name)).toEqual(["Dracaena trifasciata", "Monstera deliciosa"]);
  });
});
