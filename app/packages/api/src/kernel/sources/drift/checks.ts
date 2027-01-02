// The fixed requests of the weekly source check (US-DEV-03, NFR-17, issue 1672) and the fields the app reads from each
// answer. One well-known species, so a right answer is known beforehand. drift.test.ts runs the app's own readers and fails
// when they ask for something that is missing here.
import { IUCN_CATEGORIES, commonsRequest } from "@pflanzendex/core";
import type { SourceRequest } from "@pflanzendex/core";
import { wikidataEntity, wikipediaSummary } from "../endpoints";

/**
 * What a field must hold: some text, an address the app takes as a Commons file, a positive whole number, yes or no, or
 * one of the named values.
 */
export type Expected = "text" | "Commons file" | "number" | "boolean" | readonly string[];

/** The answers so far, by the name of their check. */
export type Answers = ReadonlyMap<string, unknown>;

export interface SourceCheck {
  /** Names the request in the report. */
  readonly name: string;
  /** The request; `null` when it needs a value that an earlier answer did not give. */
  readonly request: (answers: Answers) => SourceRequest | null;
  /**
   * The fields by path. Three steps besides a plain key: `*` is the first entry of a list or object, `rank=genus` the
   * entry of a list with that value, and the empty path the whole answer.
   */
  readonly fields: Readonly<Record<string, Expected>>;
}

const SPECIES = "Monstera deliciosa";
const GENUS = "Monstera";

function step(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined;
  if (key === "*") return Object.values(value)[0];
  const [name, wanted] = key.split("=");
  if (wanted === undefined) return (value as Record<string, unknown>)[key];
  return Object.values(value).find((entry) => step(entry, name ?? "") === wanted);
}

/** The value at a path of `SourceCheck.fields`; `undefined` when a step is missing. */
export const readPath = (data: unknown, path: string): unknown =>
  path === "" ? data : path.split(".").reduce(step, data);

const gbif = (path: string, query?: Record<string, string>): SourceRequest => ({
  source: "gbif",
  path,
  ...(query ? { query } : {}),
});

/** A request that needs the number at `path` in the answer of the check `from`. */
const withNumber =
  (from: string, path: string, build: (value: number) => SourceRequest) => (answers: Answers) => {
    const value = readPath(answers.get(from), path);
    return typeof value === "number" ? build(value) : null;
  };

const SUMMARY_FIELDS = {
  title: "text",
  type: ["standard"],
  extract: "text",
  wikibase_item: "text",
  "content_urls.desktop.page": "text",
  "originalimage.source": "Commons file",
  "thumbnail.source": "text",
} as const;

export const SOURCE_CHECKS: readonly SourceCheck[] = [
  {
    name: "name match",
    request: () => ({
      source: "opentree",
      path: "/tnrs/match_names",
      body: { names: [SPECIES], context_name: "Land plants", do_approximate_matching: false },
    }),
    fields: {
      "results.*.name": [SPECIES],
      "results.*.matches.*.is_approximate_match": "boolean",
      "results.*.matches.*.is_synonym": "boolean",
      "results.*.matches.*.taxon.rank": ["species"],
      "results.*.matches.*.taxon.ott_id": "number",
      "results.*.matches.*.taxon.unique_name": "text",
    },
  },
  {
    name: "lineage",
    request: withNumber("name match", "results.*.matches.*.taxon.ott_id", (id) => ({
      source: "opentree",
      path: "/taxonomy/taxon_info",
      body: { ott_id: id, include_lineage: true },
    })),
    fields: {
      "lineage.rank=genus.name": [GENUS],
      "lineage.rank=family.name": "text",
      "lineage.rank=order.name": "text",
    },
  },
  {
    name: "German article",
    request: () => wikipediaSummary(SPECIES),
    fields: SUMMARY_FIELDS,
  },
  {
    name: "item",
    request: (answers) => {
      const id = readPath(answers.get("German article"), "wikibase_item");
      return typeof id === "string" ? wikidataEntity(id) : null;
    },
    fields: {
      "entities.*.labels.de.value": "text",
      "entities.*.claims.P105.*.mainsnak.datavalue.value.id": ["Q7432"],
    },
  },
  {
    name: "species match",
    request: () => gbif("/species/match", { name: SPECIES, rank: "SPECIES", kingdom: "Plantae" }),
    fields: {
      usageKey: "number",
      matchType: ["EXACT"],
      rank: ["SPECIES"],
      family: "text",
    },
  },
  {
    name: "Red List category",
    request: withNumber("species match", "usageKey", (key) =>
      gbif(`/species/${key}/iucnRedListCategory`),
    ),
    // NE, not evaluated, is a right answer too: the app shows no category then.
    fields: { code: [...IUCN_CATEGORIES, "NE"] },
  },
  {
    name: "occurrence count",
    request: withNumber("species match", "usageKey", (key) =>
      gbif("/occurrence/count", { taxonKey: String(key) }),
    ),
    fields: { "": "number" },
  },
  {
    name: "genus match",
    request: () => gbif("/species/match", { name: GENUS, rank: "GENUS", kingdom: "Plantae" }),
    fields: { usageKey: "number", rank: ["GENUS"] },
  },
  {
    name: "species of the genus",
    request: withNumber("genus match", "usageKey", (key) =>
      gbif("/species/search", {
        rank: "SPECIES",
        status: "ACCEPTED",
        highertaxonKey: String(key),
        limit: "0",
      }),
    ),
    fields: { count: "number" },
  },
  {
    // The example file of Commons itself: it is kept for good.
    name: "image file",
    request: () => commonsRequest("File:Example.jpg"),
    fields: {
      "query.pages.*.imageinfo.*.url": "Commons file",
      "query.pages.*.imageinfo.*.descriptionurl": "Commons file",
      "query.pages.*.imageinfo.*.extmetadata.LicenseShortName.value": "text",
      "query.pages.*.imageinfo.*.extmetadata.Artist.value": "text",
    },
  },
];
