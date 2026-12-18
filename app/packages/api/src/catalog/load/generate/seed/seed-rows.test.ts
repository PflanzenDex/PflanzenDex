// US-BES-12, round 6 (#2968): the seed writer turns the normalized catalog into the rows of the next seed file. Fixtures only; no network.
import { normalize } from "@pflanzendex/core";
import { describe, expect, it } from "vitest";
import type { Cited } from "../resolve/names.ts";
import type { CultivarOut, SpeciesRow } from "../rows/row-types.ts";
import { synonymKey } from "./seed-model.ts";
import type { StartRow } from "./seed-model.ts";
import { buildSeedRows } from "./seed-rows.ts";
import type { SeedBuildInput } from "./seed-rows.ts";

const READ_AT = "2026-12-18T10:00:00.000Z";
const SYNONYM_READ_AT = "2026-12-17T08:00:00.000Z";
const FATSIA = 3039046;
const ADENIUM = 7155887;

function gbifCited(name: string): Cited {
  return {
    value: name,
    feed: "gbif",
    url: `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(name)}&strict=false`,
    license: "CC-BY-4.0",
    retrievedAt: READ_AT,
  };
}

function species(name: string, gbifKey: number, overrides: Partial<SpeciesRow> = {}): SpeciesRow {
  return {
    nameKey: normalize(name),
    gbifKey,
    name,
    family: "Apocynaceae",
    familyDe: null,
    de: null,
    en: null,
    sources: [gbifCited(name)],
    synonyms: [],
    listedBy: [],
    ...overrides,
  };
}

/** A cultivar that only the species article names (a weak link) unless `over` says otherwise. */
function cultivar(name: string, speciesKey: number, over: Partial<CultivarOut> = {}): CultivarOut {
  const article: Cited = {
    value: name,
    feed: "wikipedia",
    url: "https://en.wikipedia.org/wiki/Fatsia_japonica",
    license: "CC-BY-SA-4.0",
    retrievedAt: READ_AT,
  };
  return {
    nameKey: normalize(name),
    name,
    speciesKey,
    wikidataId: null,
    de: null,
    en: null,
    sources: [article],
    marker: "Variegat",
    link: "species-article",
    listedBy: [],
    ...over,
  };
}

/** A cultivar with its own Wikipedia article, so it is not a weak link. */
function ownArticleCultivar(name: string, speciesKey: number): CultivarOut {
  const own: Cited = {
    value: name,
    feed: "wikipedia",
    url: "https://en.wikipedia.org/wiki/Fatsia_japonica_%27Variegata%27",
    license: "CC-BY-SA-4.0",
    retrievedAt: READ_AT,
  };
  return cultivar(name, speciesKey, { link: "cultivar-page", sources: [own] });
}

const FATSIA_START: StartRow = { latin: "Fatsia japonica", gbifAcceptedKey: FATSIA, synonyms: [] };

function input(over: Partial<SeedBuildInput> = {}): SeedBuildInput {
  return { species: [], cultivars: [], start: [], verified: new Map(), ...over };
}

describe("US-BES-12 seed rows", () => {
  it("US-BES-12: a pool species becomes a species row whose sources carry the GBIF record and the day it was read", () => {
    const de: Cited = {
      value: "Wüstenrose",
      feed: "wikipedia",
      url: "https://de.wikipedia.org/wiki/Adenium_obesum",
      license: "CC-BY-SA-4.0",
      retrievedAt: READ_AT,
    };
    const { rows } = buildSeedRows(
      input({ species: [species("Adenium obesum", ADENIUM, { de })] }),
    );
    const gbifSource = {
      source: "gbif",
      url: `https://www.gbif.org/species/${ADENIUM}`,
      license: "CC-BY-4.0",
      retrievedOn: "2026-12-18",
    };
    expect(rows).toEqual([
      {
        kind: "species",
        latin: "Adenium obesum",
        species: null,
        cultivar: null,
        tradeNames: [],
        german: "Wüstenrose",
        english: null,
        familyLatin: "Apocynaceae",
        familyGerman: null,
        synonyms: [],
        gbifAcceptedKey: ADENIUM,
        sources: {
          latin: gbifSource,
          gbifAcceptedKey: gbifSource,
          familyLatin: gbifSource,
          german: {
            source: "wikipedia",
            url: "https://de.wikipedia.org/wiki/Adenium_obesum",
            license: "CC-BY-SA-4.0",
            retrievedOn: "2026-12-18",
          },
        },
      },
    ]);
  });

  it("US-BES-12: a species that the start list already holds is not repeated and is reported", () => {
    const build = buildSeedRows(
      input({ species: [species("Fatsia japonica", FATSIA)], start: [FATSIA_START] }),
    );
    expect(build.rows).toEqual([]);
    expect(build.report.startDuplicates).toEqual([
      { name: "Fatsia japonica", reason: "start-list" },
    ]);
  });

  it("US-BES-12: a synonym is kept only when its own GBIF record confirms it, with the day that record was read", () => {
    const verified = new Map([[synonymKey(11041822, "Sansevieria trifasciata"), SYNONYM_READ_AT]]);
    const dracaena = species("Dracaena trifasciata", 11041822, {
      synonyms: ["Sansevieria trifasciata"],
    });
    const [row] = buildSeedRows(input({ species: [dracaena], verified })).rows;
    expect(row?.synonyms).toEqual(["Sansevieria trifasciata"]);
    expect(row?.sources.synonyms).toEqual([
      {
        source: "gbif",
        url: "https://www.gbif.org/species/11041822",
        license: "CC-BY-4.0",
        retrievedOn: "2026-12-17",
        items: ["Sansevieria trifasciata"],
      },
    ]);
  });

  it("US-BES-12: an infraspecific name or an unconfirmed synonym is left out and reported with its reason", () => {
    const arum = species("Arum italicum", 2769000, {
      synonyms: ["Arum italicum subsp. italicum", "Arum maculatum"],
    });
    const build = buildSeedRows(input({ species: [arum] }));
    expect(build.rows[0]?.synonyms).toEqual([]);
    expect(build.report.synonymsDropped).toEqual([
      {
        species: "Arum italicum",
        synonym: "Arum italicum subsp. italicum",
        reason: "not-binomial",
      },
      { species: "Arum italicum", synonym: "Arum maculatum", reason: "unverified" },
    ]);
  });

  it("US-BES-12: a cultivar with its own article links to a species of the start list by its GBIF key and keeps that source", () => {
    const build = buildSeedRows(
      input({
        cultivars: [ownArticleCultivar("Fatsia japonica 'Variegata'", FATSIA)],
        start: [FATSIA_START],
      }),
    );
    expect(build.rows).toEqual([
      {
        kind: "cultivar",
        latin: "Fatsia japonica 'Variegata'",
        species: "Fatsia japonica",
        cultivar: "Variegata",
        tradeNames: [],
        german: null,
        english: null,
        familyLatin: null,
        familyGerman: null,
        synonyms: [],
        gbifAcceptedKey: null,
        sources: {
          latin: {
            source: "wikipedia",
            url: "https://en.wikipedia.org/wiki/Fatsia_japonica_%27Variegata%27",
            license: "CC-BY-SA-4.0",
            retrievedOn: "2026-12-18",
          },
        },
      },
    ]);
  });

  it("US-VAR-01: a cultivar that only the species article names (a weak link) is left out with the reason weak-link, and its species row stays", () => {
    const build = buildSeedRows(
      input({
        species: [species("Fatsia japonica", FATSIA)],
        cultivars: [cultivar("Fatsia japonica 'Variegata'", FATSIA)],
      }),
    );
    expect(build.rows.map((row) => row.latin)).toEqual(["Fatsia japonica"]);
    expect(build.report.cultivars).toBe(0);
    expect(build.report.dropped).toEqual([
      { name: "Fatsia japonica 'Variegata'", reason: "weak-link" },
    ]);
  });

  it("US-VAR-01: a weak-link cultivar does not block a later cultivar of the same name that has its own article", () => {
    const build = buildSeedRows(
      input({
        species: [species("Fatsia japonica", FATSIA)],
        cultivars: [
          cultivar("Fatsia japonica 'Variegata'", FATSIA),
          ownArticleCultivar("Fatsia japonica 'Variegata'", FATSIA),
        ],
      }),
    );
    expect(build.report.dropped).toEqual([
      { name: "Fatsia japonica 'Variegata'", reason: "weak-link" },
    ]);
    expect(build.rows.map((row) => row.latin)).toEqual([
      "Fatsia japonica",
      "Fatsia japonica 'Variegata'",
    ]);
  });

  it("US-VAR-01: the report counts each drop by its reason, so the weak links are counted apart from the other cultivars left out", () => {
    const build = buildSeedRows(
      input({
        species: [species("Adenium obesum subsp. socotranum", 9)],
        start: [FATSIA_START],
        cultivars: [
          cultivar("Fatsia japonica 'Variegata'", FATSIA),
          cultivar("Fatsia japonica 'Spider'", FATSIA),
          cultivar("Unknown 'Sort'", 4242),
        ],
      }),
    );
    expect(build.report.droppedByReason).toEqual({
      "not-binomial": 1,
      "weak-link": 2,
      "species-not-in-seeds": 1,
    });
  });

  it("US-BES-12: a cultivar whose species is in neither the pool nor the start list is left out with its reason", () => {
    const build = buildSeedRows(
      input({ cultivars: [cultivar("Fatsia japonica 'Variegata'", FATSIA)] }),
    );
    expect(build.rows).toEqual([]);
    expect(build.report.dropped).toEqual([
      { name: "Fatsia japonica 'Variegata'", reason: "species-not-in-seeds" },
    ]);
  });

  it("US-BES-12: rows are sorted by name key, and a species comes before its cultivars", () => {
    const build = buildSeedRows(
      input({
        species: [species("Zamia furfuracea", 5), species("Adenium obesum", ADENIUM)],
        cultivars: [ownArticleCultivar("Adenium obesum 'Triumph'", ADENIUM)],
      }),
    );
    expect(build.rows.map((row) => row.latin)).toEqual([
      "Adenium obesum",
      "Adenium obesum 'Triumph'",
      "Zamia furfuracea",
    ]);
  });

  it("US-BES-12: a value without a licence or a GBIF record is null and has no key in sources", () => {
    const noLicence: Cited = {
      value: "Wüstenrose",
      feed: "wikipedia",
      url: "https://de.wikipedia.org/wiki/Adenium_obesum",
      license: null,
      retrievedAt: READ_AT,
    };
    const article: Cited = {
      value: "Adenium obesum",
      feed: "wikipedia",
      url: "https://en.wikipedia.org/wiki/Adenium_obesum",
      license: "CC-BY-SA-4.0",
      retrievedAt: READ_AT,
    };
    const [row] = buildSeedRows(
      input({
        species: [species("Adenium obesum", ADENIUM, { de: noLicence, sources: [article] })],
      }),
    ).rows;
    expect(row?.german).toBeNull();
    expect(row?.familyLatin).toBeNull();
    expect(row?.gbifAcceptedKey).toBeNull();
    expect(Object.keys(row?.sources ?? {})).toEqual(["latin"]);
    expect(row?.sources.latin).toEqual({
      source: "wikipedia",
      url: "https://en.wikipedia.org/wiki/Adenium_obesum",
      license: "CC-BY-SA-4.0",
      retrievedOn: "2026-12-18",
    });
  });

  it("US-BES-12: a name that is not a binomial in normal form is left out with its reason", () => {
    const build = buildSeedRows(
      input({ species: [species("Adenium obesum subsp. socotranum", 9)] }),
    );
    expect(build.rows).toEqual([]);
    expect(build.report.dropped).toEqual([
      { name: "Adenium obesum subsp. socotranum", reason: "not-binomial" },
    ]);
  });
});
