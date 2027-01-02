import { describe, expect, it } from "vitest";
import { appError, buildTaxonomy, failed, fetchSnapshots, ok } from "@pflanzendex/core";
import type { ErrorCode, SourceClient, SourceRequest } from "@pflanzendex/core";
import { SOURCE_CHECKS, readPath } from "./checks";
import { CHANGED_HEADING, UNREACHABLE_HEADING, checkSources, renderReport } from "./drift";

// Shortened answers of the real sources, one per check.
const ANSWERS: Readonly<Record<string, unknown>> = {
  "name match": {
    results: [
      {
        name: "Monstera deliciosa",
        matches: [
          {
            is_approximate_match: false,
            is_synonym: false,
            taxon: { rank: "species", ott_id: 11, unique_name: "Monstera deliciosa" },
          },
        ],
      },
    ],
  },
  lineage: {
    lineage: [
      { rank: "genus", name: "Monstera" },
      { rank: "family", name: "Araceae" },
      { rank: "order", name: "Alismatales" },
    ],
  },
  "German article": {
    title: "Fensterblatt",
    type: "standard",
    extract: "Eine Pflanze.",
    wikibase_item: "Q1",
    content_urls: { desktop: { page: "https://de.wikipedia.org/wiki/X" } },
    originalimage: { source: "https://upload.wikimedia.org/wikipedia/commons/a/ab/A.jpg" },
    thumbnail: { source: "https://upload.wikimedia.org/y.jpg" },
  },
  item: {
    entities: {
      Q1: {
        labels: { de: { value: "Fensterblatt" } },
        claims: { P105: [{ mainsnak: { datavalue: { value: { id: "Q7432" } } } }] },
      },
    },
  },
  "species match": { usageKey: 22, matchType: "EXACT", rank: "SPECIES", family: "Araceae" },
  "Red List category": { code: "LC" },
  "occurrence count": 1234,
  "genus match": { usageKey: 33, rank: "GENUS" },
  "species of the genus": { count: 50 },
  "image file": {
    query: {
      pages: {
        "6": {
          imageinfo: [
            {
              url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/A.jpg",
              descriptionurl: "https://commons.wikimedia.org/wiki/File:A.jpg",
              extmetadata: { LicenseShortName: { value: "CC0" }, Artist: { value: "A" } },
            },
          ],
        },
      },
    },
  },
};

const all = new Map(Object.entries(ANSWERS));
const nameOf = (request: SourceRequest) =>
  SOURCE_CHECKS.find((c) => JSON.stringify(c.request(all)) === JSON.stringify(request))?.name;

/** A client that answers from `answers`; a request that no check makes is kept in `unknown`. */
function fakeSources(answers: Readonly<Record<string, unknown>>, error?: ErrorCode) {
  const unknown: SourceRequest[] = [];
  const sources: SourceClient = {
    get: async (request) => {
      const name = nameOf(request);
      if (name === undefined) unknown.push(request);
      if (error) return failed(appError(error));
      const provenance = { source: request.source, url: "", retrievedAt: "2027-01-02T00:00:00Z" };
      return name !== undefined && name in answers
        ? ok({ kind: "found", data: answers[name], provenance, cached: false })
        : ok({ kind: "not_found", provenance, cached: false });
    },
  };
  return { sources, unknown };
}

const unwrap = (data: unknown, path: string): Record<string, unknown> =>
  readPath(data, path) as Record<string, unknown>;

describe("US-DEV-03 NFR-17 check of the real sources for format changes (issue 1672)", () => {
  it("reports nothing when every source answers in the form the app reads", async () => {
    const result = await checkSources(fakeSources(ANSWERS).sources);
    expect(result).toEqual({ changed: [], unreachable: [], skipped: [] });
    expect(renderReport(result)).not.toContain("## ");
  });

  it("covers every request of the taxonomy build and of the catalog fill", async () => {
    const { sources, unknown } = fakeSources(ANSWERS);
    const tree = await buildTaxonomy(sources, ["Monstera deliciosa"]);
    const snapshots = await fetchSnapshots(sources, "species-1", "Monstera deliciosa");
    expect(unknown).toEqual([]);
    // The readers got through to their last request with these answers.
    expect(tree.ok && tree.value.taxa[0]).toMatchObject({
      text: { text: "Eine Pflanze." },
      genusSpeciesCount: { value: 50 },
      natureRarity: { iucn: { category: "LC" }, occurrences: { count: 1234 } },
    });
    expect(snapshots.ok && snapshots.value.length).toBe(3);
  });

  const fields = SOURCE_CHECKS.flatMap((check) =>
    Object.keys(check.fields)
      .filter((path) => path !== "")
      .map((path) => ({ check, path })),
  );
  it.each(fields)(
    "names the source and the field $path when it is gone",
    async ({ check, path }) => {
      const data = structuredClone(ANSWERS[check.name]);
      const at = path.lastIndexOf(".");
      unwrap(data, at < 0 ? "" : path.slice(0, at))[path.slice(at + 1)] = undefined;
      const result = await checkSources(fakeSources({ ...ANSWERS, [check.name]: data }).sources);
      const source = check.request(all)?.source;
      const found = result.changed.filter((f) => f.what.includes(`\`${path}\``));
      expect(found).toMatchObject([{ source, check: check.name }]);
      expect(renderReport(result)).toContain(CHANGED_HEADING);
    },
  );

  it("reports a changed kind without the value of the answer", async () => {
    const answers = { ...ANSWERS, "occurrence count": { total: "secret" } };
    const report = renderReport(await checkSources(fakeSources(answers).sources));
    expect(report).toContain("**gbif**, occurrence count: the whole answer: expected number");
    expect(report).not.toContain("secret");
  });

  it.each(["source.unavailable", "source.timeout", "source.rate_limited"] as const)(
    "reports %s as not reachable, not as a format change",
    async (code) => {
      const result = await checkSources(fakeSources(ANSWERS, code).sources);
      expect(result.changed).toEqual([]);
      expect(result.unreachable.length).toBeGreaterThan(0);
      expect(result.skipped).toContain("lineage");
      const report = renderReport(result);
      expect(report).toContain(UNREACHABLE_HEADING);
      expect(report).not.toContain(CHANGED_HEADING);
    },
  );

  it.each(["source.request_rejected", "source.response_invalid"] as const)(
    "reports %s as a change: the request or the answer no longer fits",
    async (code) => {
      const result = await checkSources(fakeSources(ANSWERS, code).sources);
      expect(result.changed.length).toBeGreaterThan(0);
      expect(result.unreachable).toEqual([]);
    },
  );

  it("reports an image address that the app does not take as a Commons file", async () => {
    const article = {
      ...(ANSWERS["German article"] as object),
      originalimage: { source: "https://example.org/a.jpg" },
    };
    const answers = { ...ANSWERS, "German article": article };
    const result = await checkSources(fakeSources(answers).sources);
    expect(result.changed).toMatchObject([
      { source: "wikipedia", what: expect.stringContaining("expected Commons file") },
    ]);
  });

  it("reports an address that is gone as a change", async () => {
    const rest = Object.fromEntries(Object.entries(ANSWERS).filter(([name]) => name !== "lineage"));
    const missing = await checkSources(fakeSources(rest).sources);
    expect(missing.changed).toMatchObject([
      { source: "opentree", what: expect.stringContaining("404") },
    ]);
  });
});
