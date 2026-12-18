// US-POK-02: the generator's options are read strictly, and one whole run over fixture answers (no network) writes the
// normalized catalog and the report, with every duplicate and skip recorded (P-10). US-VAR-01: the variegated cultivar is
// linked to its species by the GBIF key.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FAKE_RETRIEVED_AT,
  routedFeed,
  wikidataEntity,
  wikidataRoute,
} from "./source/fake-feed.ts";
import { parseOptions, runCatalogGenerate } from "./cli.ts";
import { realDeps } from "./real-deps.ts";
import { FeedError } from "./source/client.ts";
import type { GenerateDeps } from "./cli.ts";

const OUT = "/scratch/catalog-fill";
const CACHE = "/scratch/cache";
const SOURCE_HOSTS = [
  "api.gbif.org",
  "de.wikipedia.org",
  "en.wikipedia.org",
  "query.wikidata.org",
  "www.wikidata.org",
];

type Json = Record<string, unknown>;

const accepted = (usageKey: number, canonicalName: string, family: string): Json => ({
  usageKey,
  canonicalName,
  rank: "SPECIES",
  kingdom: "Plantae",
  family,
  status: "ACCEPTED",
  matchType: "EXACT",
  confidence: 100,
});

/** GBIF answers by the searched name; a name it lacks is matchType NONE (unresolved). */
const GBIF_MATCH: Readonly<Record<string, Json>> = {
  "Monstera deliciosa": accepted(2868241, "Monstera deliciosa", "Araceae"),
  "Epipremnum aureum": accepted(7000001, "Epipremnum aureum", "Araceae"),
  "Haworthia fasciata": accepted(5100002, "Haworthia fasciata", "Asphodelaceae"),
  "Sansevieria trifasciata": {
    ...accepted(2770610, "Sansevieria trifasciata", "Asparagaceae"),
    status: "SYNONYM",
    acceptedUsageKey: 11041822,
  },
};

const ENTITIES = {
  Q101: wikidataEntity("Q101", {
    taxon: "Monstera deliciosa",
    labels: { de: "Fensterblatt" },
    sitelinks: { enwiki: "Monstera deliciosa" },
  }),
  Q104: wikidataEntity("Q104", { taxon: "Epipremnum aureum", sitelinks: { dewiki: "Efeutute" } }),
  Q105: wikidataEntity("Q105", { taxon: "Sansevieria trifasciata" }),
  Q108: wikidataEntity("Q108", { taxon: "Zantedeschia aethiopica" }),
  // A German article with a taxon item (a genus-only name, so the match skips it as higher-rank).
  Q109: wikidataEntity("Q109", { taxon: "Graslilie" }),
  Q107: wikidataEntity("Q107", {
    taxon: "Haworthia fasciata",
    labels: { de: "Zebrahaworthie", en: "Zebra haworthia" },
  }),
  Q6001: wikidataEntity("Q6001", {
    taxon: "Monstera deliciosa 'Albo Variegata'",
    instanceOf: "Q5000",
    descriptions: { en: "variegated cultivar of Monstera deliciosa" },
    sitelinks: { enwiki: "Monstera deliciosa 'Albo Variegata'" },
  }),
  Q7004: wikidataEntity("Q7004", { taxon: "Asphodelaceae", labels: { de: "Affodillgewächse" } }),
};

const wikidata = wikidataRoute(
  { houseplant: ["Q3"], cultivar: ["Q5000"], Asphodelaceae: ["Q7004"] },
  ENTITIES,
);

const bindings = (ids: readonly string[]) => ({
  results: {
    bindings: ids.map((id) => ({ item: { value: `http://www.wikidata.org/entity/${id}` } })),
  },
});

function sparql(url: URL): unknown {
  const query = url.searchParams.get("query") ?? "";
  // The cultivars of houseplant parents (P171) are none in this world; the houseplant items answer the P366 query only.
  if (query.includes("P171")) return bindings([]);
  if (query.includes("P366")) return bindings(["Q101", "Q105", "Q107"]);
  // The genus query lists several genera in one VALUES block (round 5, batched).
  const genera = [
    ...(/VALUES \?prefix \{([^}]*)\}/u.exec(query)?.[1] ?? "").matchAll(/"([A-Za-z]+) "/gu),
  ].map((m) => m[1]);
  return bindings(genera.includes("Monstera") ? ["Q6001"] : []);
}

function gbif(url: URL): unknown {
  if (url.pathname === "/v1/species/match") {
    return GBIF_MATCH[url.searchParams.get("name") ?? ""] ?? { matchType: "NONE" };
  }
  if (url.pathname === "/v1/species/11041822") {
    return {
      key: 11041822,
      canonicalName: "Dracaena trifasciata",
      rank: "SPECIES",
      kingdom: "Plantae",
      family: "Asparagaceae",
      taxonomicStatus: "ACCEPTED",
    };
  }
  return undefined;
}

const PAGE_ITEMS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  en: {
    "Monstera deliciosa": "Q101",
    "Sansevieria trifasciata": "Q105",
    "Haworthia fasciata": "Q107",
    "Zantedeschia aethiopica": "Q108",
  },
  de: { Efeutute: "Q104", Graslilie: "Q109" },
};

const WIKITEXT: Readonly<Record<string, string>> = {
  "en:Houseplant":
    "* [[Monstera deliciosa]]\n* [[Sansevieria trifasciata]]\n* [[Haworthia fasciata]]\n:see also [[Category:Plants]]",
  "de:Zimmerpflanze": "* [[Graslilie]]\n* [[Efeutute]]",
  "de:Liste luftreinigender Pflanzen": "* [[Efeutute]]\n* ohne Link",
  // The species article is read for its quoted cultivars (US-VAR-01); this one names none, the cultivar comes from Wikidata.
  "en:Monstera deliciosa": "'''Monstera deliciosa''' is a climbing plant of the family Araceae.",
};

// The category members of the four houseplant and ornamental-plant categories (titles as the reader asks them); each
// member is a title that a list already names, so the candidates of this world do not grow.
const CATEGORY_MEMBERS: Readonly<Record<string, readonly string[]>> = {
  "en:Category:House plants": ["Monstera deliciosa"],
  "en:Category:Geophytic peperomias": [],
  // A garden plant that only the ornamental category lists: the scope rule drops it (US-BES-12, P-10).
  "en:Category:Ornamental plants": ["Sansevieria trifasciata", "Zantedeschia aethiopica"],
  "de:Kategorie:Zierpflanze": ["Efeutute"],
  "en:Category:Ornamental plant cultivars": [],
};

function wikipedia(url: URL): unknown {
  const lang = url.hostname.split(".")[0] ?? "";
  if (url.searchParams.get("list") === "search") return { query: { search: [] } };
  if (url.searchParams.get("list") === "categorymembers") {
    // A category the world does not fill is empty, and a subcategory read finds none (one level, US-BES-12).
    const members =
      url.searchParams.get("cmtype") === "subcat"
        ? undefined
        : CATEGORY_MEMBERS[`${lang}:${url.searchParams.get("cmtitle") ?? ""}`];
    return { query: { categorymembers: (members ?? []).map((title) => ({ title })) } };
  }
  if (url.searchParams.get("action") === "parse") {
    const text = WIKITEXT[`${lang}:${url.searchParams.get("page") ?? ""}`];
    // A page the world lacks is a missing article, as MediaWiki answers it (the run goes on and records the skip).
    return text === undefined ? { error: { code: "missingtitle" } } : { parse: { wikitext: text } };
  }
  if (url.searchParams.get("prop") === "pageprops") {
    const items = PAGE_ITEMS[lang] ?? {};
    const titles = (url.searchParams.get("titles") ?? "").split("|");
    return {
      query: {
        pages: titles.map((title) => {
          const id = items[title];
          return id ? { title, pageprops: { wikibase_item: id } } : { title, missing: true };
        }),
      },
    };
  }
  return undefined;
}

/** The fixture world: every host the generator asks, and nothing else (an unknown request fails the run). */
function world(url: URL): unknown {
  switch (url.hostname) {
    case "www.wikidata.org":
      return wikidata(url);
    case "query.wikidata.org":
      return sparql(url);
    case "api.gbif.org":
      return gbif(url);
    default:
      return url.hostname.endsWith(".wikipedia.org") ? wikipedia(url) : undefined;
  }
}

function harness(argv: readonly string[]) {
  const files = new Map<string, string>();
  const lines: string[] = [];
  const feed = routedFeed(world);
  const deps: GenerateDeps = {
    argv,
    env: {},
    client: () => feed,
    write: async (file, text) => {
      files.set(file, text);
    },
    out: (line) => {
      lines.push(line);
    },
    now: () => new Date(FAKE_RETRIEVED_AT),
  };
  return { deps, feed, files, lines };
}

const read = (files: ReadonlyMap<string, string>, file: string): Json =>
  JSON.parse(files.get(file) ?? "null") as Json;

describe("US-POK-02 generator options", () => {
  it("reads the output and cache folders and a whole-number limit (US-POK-02)", () => {
    expect(parseOptions(["--out", "/o", "--cache", "/c", "--limit", "5"], {})).toEqual({
      outDir: "/o",
      cacheDir: "/c",
      limit: 5,
    });
  });

  it("takes the folders from the environment when no flag gives them (US-POK-02)", () => {
    expect(parseOptions([], { CATALOG_GENERATE_OUT: "/o", CATALOG_GENERATE_CACHE: "/c" })).toEqual({
      outDir: "/o",
      cacheDir: "/c",
      limit: undefined,
    });
  });

  it("refuses a run without an output folder or without a cache folder (US-POK-02, P-10)", () => {
    expect(parseOptions(["--cache", "/c"], {})).toEqual({
      error: expect.stringContaining("missing --out"),
    });
    expect(parseOptions(["--out", "/o"], {})).toEqual({
      error: expect.stringContaining("missing --cache"),
    });
  });

  it("refuses a flag without a value, an unknown flag and a limit that is not a whole number (US-POK-02)", () => {
    expect(parseOptions(["--out"], {})).toEqual({
      error: expect.stringContaining("expected a --flag and its value"),
    });
    expect(parseOptions(["--out", "--cache", "/c"], {})).toEqual({
      error: expect.stringContaining("expected a --flag and its value"),
    });
    expect(parseOptions(["--out", "/o", "--cache", "/c", "--frob", "1"], {})).toEqual({
      error: "unknown option --frob",
    });
    expect(parseOptions(["--out", "/o", "--cache", "/c", "--limit", "0"], {})).toEqual({
      error: "--limit must be a whole number above 0",
    });
    expect(parseOptions(["--out", "/o", "--cache", "/c", "--limit", "2.5"], {})).toEqual({
      error: "--limit must be a whole number above 0",
    });
  });
});

describe("US-POK-02 one generator run over fixture answers", () => {
  it("writes the normalized catalog and the report, and records each duplicate and skip (US-POK-02, US-BES-12)", async () => {
    const h = harness(["--out", OUT, "--cache", CACHE]);
    expect(await runCatalogGenerate(h.deps)).toBe(0);
    expect([...h.files.keys()]).toEqual([
      `${OUT}/catalog-normalized.json`,
      `${OUT}/catalog-report.json`,
      `${OUT}/catalog-report.md`,
      `${OUT}/catalog-cut-off.json`,
    ]);
    // Every species fits under the limit of 800 (US-POK-02, round 5): nothing is cut, and the file says so.
    const cutOff = read(h.files, `${OUT}/catalog-cut-off.json`);
    expect(cutOff).toMatchObject({ limit: 800, cut: [] });
    expect(h.lines.join("\n")).toMatch(
      /pool: \d+ species kept \(limit 800 counted, \d+ start-list duplicates outside the count\), 0 species cut/u,
    );

    const normalized = read(h.files, `${OUT}/catalog-normalized.json`);
    expect(normalized.schema).toBe("catalog-normalized/1");
    expect(normalized.species).toEqual([
      expect.objectContaining({
        name: "Haworthia fasciata",
        gbifKey: 5100002,
        family: "Asphodelaceae",
        familyDe: {
          value: "Affodillgewächse",
          feed: "wikidata",
          url: "https://www.wikidata.org/wiki/Q7004",
          license: "CC0-1.0",
          retrievedAt: FAKE_RETRIEVED_AT,
        },
        de: expect.objectContaining({ value: "Zebrahaworthie", feed: "wikidata" }),
        en: expect.objectContaining({ value: "Zebra haworthia", feed: "wikidata" }),
      }),
    ]);

    const report = read(h.files, `${OUT}/catalog-report.json`);
    expect(report.schema).toBe("catalog-generate-report/1");
    expect(report.counts).toMatchObject({
      candidates: 5,
      matched: 4,
      speciesRows: 1,
      duplicatesOfStart: 3,
      startListMatched: 3,
      // The Wikidata item of the cultivar and the Monstera article, which the species articles read (US-VAR-01).
      cultivarsExamined: 2,
      cultivarRows: 1,
      collectSkipped: 1,
    });
    expect(report.collectSkippedByReason).toEqual({ "ornamental-only": 1 });
    expect(report.skippedByReason).toEqual({ "higher-rank": 1 });
    expect(report.familyBySource).toEqual({ wikidata: 1, wikipedia: 0, none: 0 });
    // Three named list pages, the 21 category pages (the four categories and the 17 houseplant groups, US-BES-12) and the
    // cultivar category (US-VAR-01).
    expect(report.lists).toHaveLength(25);
    expect((report.duplicatesOfStart as { name: string }[]).map((d) => d.name)).toEqual([
      "Monstera deliciosa",
      "Dracaena trifasciata",
      "Epipremnum aureum",
    ]);

    const markdown = h.files.get(`${OUT}/catalog-report.md`) ?? "";
    expect(markdown).toContain("# Catalog generation report (catalog-generate-report/1)");
    expect(h.lines).toContain(`written: ${OUT}`);
  });

  it("links the variegated cultivar to its species by the GBIF key of the species (US-VAR-01)", async () => {
    const h = harness(["--out", OUT, "--cache", CACHE]);
    await runCatalogGenerate(h.deps);
    const normalized = read(h.files, `${OUT}/catalog-normalized.json`);
    expect(normalized.cultivars).toEqual([
      expect.objectContaining({
        speciesKey: 2868241,
        wikidataId: "Q6001",
        sources: [
          expect.objectContaining({ feed: "wikidata" }),
          expect.objectContaining({
            feed: "wikipedia",
            url: "https://en.wikipedia.org/wiki/Monstera_deliciosa_'Albo_Variegata'",
          }),
        ],
      }),
    ]);
  });

  it("records every collect source of a row and keeps a candidate only with a houseplant source (US-BES-12, P-10)", async () => {
    const h = harness(["--out", OUT, "--cache", CACHE]);
    await runCatalogGenerate(h.deps);
    const normalized = read(h.files, `${OUT}/catalog-normalized.json`);
    expect(normalized.species).toEqual([
      expect.objectContaining({
        listedBy: [
          expect.objectContaining({ role: "houseplant", kind: "wikidata", title: "Q3" }),
          expect.objectContaining({ role: "houseplant", kind: "list", title: "Houseplant" }),
        ],
      }),
    ]);
    const report = read(h.files, `${OUT}/catalog-report.json`);
    expect(report.collectSkipped).toEqual([
      {
        name: "Zantedeschia aethiopica",
        reason: "ornamental-only",
        source: "en:Category:Ornamental plants",
      },
    ]);
    expect(report.speciesByListing).toMatchObject({ "houseplant en list: Houseplant": 1 });
    expect(h.lines.join("\n")).toContain("0 not a taxon, 0 list pages");
    expect(h.lines.join("\n")).toContain("1 listed only by an ornamental-plant source (not kept)");
  });

  it("gives a cultivar the link of its kind and the listing of its species (US-VAR-01, US-BES-12)", async () => {
    const h = harness(["--out", OUT, "--cache", CACHE]);
    await runCatalogGenerate(h.deps);
    const normalized = read(h.files, `${OUT}/catalog-normalized.json`);
    expect(normalized.cultivars).toEqual([
      expect.objectContaining({
        link: "wikidata",
        listedBy: expect.arrayContaining([
          expect.objectContaining({
            role: "houseplant",
            kind: "category",
            title: "Category:House plants",
          }),
        ]),
      }),
    ]);
  });

  it("a smoke run with --limit keeps the first candidates only (US-POK-02)", async () => {
    const h = harness(["--out", OUT, "--cache", CACHE, "--limit", "2"]);
    expect(await runCatalogGenerate(h.deps)).toBe(0);
    const report = read(h.files, `${OUT}/catalog-report.json`);
    expect(report.counts).toMatchObject({ candidates: 2, matched: 2, speciesRows: 0 });
  });

  it("stops when a source keeps refusing: exit 1, the reason, and no file written (US-POK-02, P-10)", async () => {
    const h = harness(["--out", OUT, "--cache", CACHE]);
    const refusing: GenerateDeps = {
      ...h.deps,
      client: () => ({
        getJson: async (feed, url) => {
          throw new FeedError(feed, url, 429, 5);
        },
      }),
    };
    expect(await runCatalogGenerate(refusing)).toBe(1);
    expect(h.files.size).toBe(0);
    expect(h.lines).toEqual([expect.stringContaining("stopped, nothing written: ")]);
    expect(h.lines[0]).toContain("request failed after 5 attempt(s): 429");
  });

  it("a call without --out exits with 2, writes nothing and asks no source (US-POK-02)", async () => {
    const h = harness(["--cache", CACHE]);
    expect(await runCatalogGenerate(h.deps)).toBe(2);
    expect(h.files.size).toBe(0);
    expect(h.feed.requested).toEqual([]);
    expect(h.lines).toEqual([expect.stringContaining("missing --out")]);
  });

  it("asks only the five sources of the policy and no other host (US-POK-02)", async () => {
    const h = harness(["--out", OUT, "--cache", CACHE]);
    await runCatalogGenerate(h.deps);
    const hosts = new Set(h.feed.requested.map((url) => new URL(url).hostname));
    expect([...hosts].sort()).toEqual([...SOURCE_HOSTS].sort());
  });
});

describe("realDeps, the deps of a real run (US-POK-02)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("writes an output file into its folder, creating the folder first (US-POK-02)", async () => {
    const root = await mkdtemp(join(tmpdir(), "catalog-real-deps-"));
    try {
      const file = join(root, "nested", "catalog-report.json");
      await realDeps([]).write(file, "{}\n");
      expect(await readFile(file, "utf8")).toBe("{}\n");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("prints each line to the console and reads the clock (US-POK-02)", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const deps = realDeps([]);
    deps.out("collect: 0 candidates");
    expect(log).toHaveBeenCalledWith("collect: 0 candidates");
    expect(deps.now()).toBeInstanceOf(Date);
  });

  it("asks the network once, then answers the same URL from the disk cache (US-POK-02)", async () => {
    const root = await mkdtemp(join(tmpdir(), "catalog-real-deps-"));
    try {
      const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      const client = realDeps([]).client(join(root, "cache"));
      const url = "https://api.gbif.org/v1/species/match?name=Monstera";
      const first = await client.getJson("gbif", url);
      const second = await client.getJson("gbif", url);
      expect(first).toMatchObject({ data: { ok: true }, cached: false });
      expect(second).toMatchObject({ data: { ok: true }, cached: true });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
