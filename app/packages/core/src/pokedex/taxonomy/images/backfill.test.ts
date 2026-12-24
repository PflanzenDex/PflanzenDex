import { describe, expect, it } from "vitest";
import { appError, failed, ok } from "../../../kernel";
import type { Result, SourceClient, SourceOutcome, SourceRequest } from "../../../kernel";
import type { ImageCandidate, TaxonImage, TaxonImageStore } from "../types";
import { orderImageBackfill, runImageBackfill } from "./backfill";
import { creditAuthor, imageLicenseOf } from "./license";

// US-POK-03 / FR-POK-07 (issue 2979): no network; the sources are a table of canned answers at the port.
const T = "2026-12-18T10:00:00.000Z";
const NOW = () => new Date(T);
const found = (source: SourceRequest["source"], data: unknown): Result<SourceOutcome> =>
  ok({
    kind: "found",
    data,
    cached: false,
    provenance: { source, url: "https://x/" + source, retrievedAt: T },
  });
const missing = (source: SourceRequest["source"]): Result<SourceOutcome> =>
  ok({
    kind: "not_found",
    cached: false,
    provenance: { source, url: "https://x/" + source, retrievedAt: T },
  });

const UPLOAD = "https://upload.wikimedia.org/wikipedia/commons/a/ab/Ficus_benjamina.jpg";
const FILE_PAGE = "https://commons.wikimedia.org/wiki/File:Ficus_benjamina.jpg";

interface World {
  /** Wikipedia summary per `<language>:<title>`. */
  summaries?: Record<string, unknown>;
  /** Wikidata rank item per qid; default species. */
  rank?: string;
  /** The Commons answer; default a free file. */
  commons?: () => Result<SourceOutcome>;
  /** Fails the request of this source instead. */
  failing?: SourceRequest["source"] | undefined;
}
const summary = (image: string | undefined, qid = "Q1") => ({
  type: "standard",
  wikibase_item: qid,
  extract: "Eine Art.",
  content_urls: { desktop: { page: "https://de.wikipedia.org/wiki/X" } },
  ...(image === undefined ? {} : { originalimage: { source: image } }),
});
const commonsAnswer = (meta: Record<string, string>, extra: Record<string, unknown> = {}) =>
  found("commons", {
    query: {
      pages: {
        "1": {
          imageinfo: [
            {
              url: UPLOAD,
              descriptionurl: FILE_PAGE,
              extmetadata: Object.fromEntries(
                Object.entries(meta).map(([k, v]) => [k, { value: v }]),
              ),
              ...extra,
            },
          ],
        },
      },
    },
  });
const FREE = { LicenseShortName: "CC BY-SA 4.0", Artist: '<a href="//c">Anna Beispiel</a>' };

function sourcesOf(world: World) {
  const seen: SourceRequest[] = [];
  const client: SourceClient = {
    async get(r) {
      seen.push(r);
      if (world.failing === r.source) return failed(appError("source.unavailable"));
      if (r.source === "wikipedia") {
        const title = decodeURIComponent(r.path.split("/").pop() as string).replaceAll("_", " ");
        const page = world.summaries?.[`${r.language}:${title}`];
        return page ? found("wikipedia", page) : missing("wikipedia");
      }
      if (r.source === "wikidata")
        return found("wikidata", {
          entities: {
            Q1: {
              claims: {
                P105: [{ mainsnak: { datavalue: { value: { id: world.rank ?? "Q7432" } } } }],
              },
            },
          },
        });
      if (r.source === "commons") return (world.commons ?? (() => commonsAnswer(FREE)))();
      throw new Error("unexpected request " + JSON.stringify(r));
    },
  };
  return { client, seen };
}

function storeOf(candidates: readonly ImageCandidate[]) {
  const saved = new Map<string, TaxonImage>();
  const store: TaxonImageStore = {
    async missing(names) {
      return candidates.filter((c) => names.includes(c.latinName) && !saved.has(c.latinName));
    },
    async save(image) {
      saved.set(image.latinName, image);
    },
  };
  return { store, saved };
}

const FICUS = { latinName: "Ficus benjamina", lookupName: "Ficus benjamina" };
const names = (...n: string[]) => ({ latinNames: async () => n });
const run = (
  world: World,
  candidates: readonly ImageCandidate[] = [FICUS],
  options: { write?: boolean } = {},
) => {
  const { client, seen } = sourcesOf(world);
  const { store, saved } = storeOf(candidates);
  const result = runImageBackfill({
    names: names(...candidates.map((c) => c.latinName)),
    store,
    sources: client,
    now: NOW,
    write: options.write ?? true,
  });
  return { result, seen, saved, store, client };
};
const withArticle: World = { summaries: { "de:Ficus benjamina": summary(UPLOAD) } };

describe("US-POK-03 the picture backfill finds a catalog picture with source and license", () => {
  it("US-POK-03 stores a licensed Commons picture with file page, license id and author", async () => {
    const { result, saved } = run(withArticle);
    const r = await result;
    expect(r.counts).toMatchObject({ stored: 1, failed: 0 });
    expect(r.reports).toEqual([
      { ...FICUS, outcome: { status: "stored", license: "CC-BY-SA-4.0" } },
    ]);
    expect(saved.get("Ficus benjamina")).toEqual({
      latinName: "Ficus benjamina",
      imageUrl: UPLOAD,
      fileUrl: FILE_PAGE,
      license: "CC-BY-SA-4.0",
      author: "Anna Beispiel",
      retrievedAt: T,
    });
  });

  it("US-POK-03 asks Wikipedia by the accepted name but stores the row under the catalog name", async () => {
    const candidate = { latinName: "Sansevieria trifasciata", lookupName: "Dracaena trifasciata" };
    const { result, saved, seen } = run(
      { summaries: { "de:Dracaena trifasciata": summary(UPLOAD) } },
      [candidate],
    );
    expect((await result).counts.stored).toBe(1);
    expect(saved.has("Sansevieria trifasciata")).toBe(true);
    expect(seen.find((r) => r.source === "wikipedia")?.path).toContain("Dracaena_trifasciata");
  });

  it("US-POK-03 falls back to the English article, like the taxonomy build", async () => {
    const { result, saved } = run({ summaries: { "en:Ficus benjamina": summary(UPLOAD) } });
    expect((await result).counts.stored).toBe(1);
    expect(saved.size).toBe(1);
  });

  it("US-POK-03 a species with no article stays unknown, nothing is stored (P-08)", async () => {
    const { result, saved, seen } = run({});
    const r = await result;
    expect(r.reports[0]?.outcome).toEqual({ status: "no_article" });
    expect(saved.size).toBe(0);
    expect(seen.some((q) => q.source === "commons")).toBe(false);
  });

  it("US-POK-03 an article that Wikidata does not confirm as a species is not used", async () => {
    const { result, saved } = run({ ...withArticle, rank: "Q34740" });
    expect((await result).reports[0]?.outcome).toEqual({ status: "no_article" });
    expect(saved.size).toBe(0);
  });

  it("US-POK-03 an article without a picture gives no picture", async () => {
    const { result } = run({ summaries: { "de:Ficus benjamina": summary(undefined) } });
    expect((await result).reports[0]?.outcome).toEqual({ status: "no_image" });
  });

  it("US-POK-03 a picture that is no Commons file (a file of one Wikipedia, a thumbnail) is not taken, and Commons is not asked", async () => {
    for (const address of [
      "https://upload.wikimedia.org/wikipedia/de/a/ab/Ficus.jpg",
      "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Ficus.jpg/320px-Ficus.jpg",
      "https://example.com/ficus.jpg",
    ]) {
      const { result, seen } = run({ summaries: { "de:Ficus benjamina": summary(address) } });
      expect((await result).reports[0]?.outcome, address).toEqual({ status: "not_on_commons" });
      expect(seen.some((q) => q.source === "commons")).toBe(false);
    }
  });

  it("US-POK-03 a file that Commons does not know, or an answer about another file, is not taken", async () => {
    const unknown = run({ ...withArticle, commons: () => missing("commons") });
    expect((await unknown.result).reports[0]?.outcome).toEqual({ status: "not_on_commons" });
    const other = run({
      ...withArticle,
      commons: () =>
        commonsAnswer(FREE, {
          descriptionurl: "https://commons.wikimedia.org/wiki/File:Other.jpg",
        }),
    });
    expect((await other.result).reports[0]?.outcome).toEqual({ status: "not_on_commons" });
    expect(other.saved.size).toBe(0);
  });

  it("US-POK-03 P-08 a license that is not on the list keeps the picture out and is counted by name", async () => {
    const licenses = ["CC BY-NC 4.0", "CC BY-ND 2.0", "GFDL", "Fair use", ""];
    for (const LicenseShortName of licenses) {
      const { result, saved } = run({
        ...withArticle,
        commons: () => commonsAnswer({ LicenseShortName }),
      });
      const r = await result;
      expect(r.reports[0]?.outcome).toEqual({
        status: "license_not_allowed",
        license: LicenseShortName || "unknown",
      });
      expect(r.refusedLicenses).toEqual({ [LicenseShortName || "unknown"]: 1 });
      expect(saved.size).toBe(0);
    }
  });

  it("US-POK-03 a file marked non-free is refused whatever license it names", async () => {
    const { result } = run({
      ...withArticle,
      commons: () => commonsAnswer({ ...FREE, NonFree: "true" }),
    });
    expect((await result).reports[0]?.outcome).toEqual({
      status: "license_not_allowed",
      license: "non-free",
    });
  });

  it("US-POK-03 an unknown or over-long author is null, never cut or invented (P-08)", async () => {
    for (const Artist of ["", "A".repeat(101)]) {
      const { result, saved } = run({
        ...withArticle,
        commons: () => commonsAnswer({ ...FREE, Artist }),
      });
      await result;
      expect(saved.get("Ficus benjamina")).toMatchObject({ license: "CC-BY-SA-4.0", author: null });
    }
  });

  it("US-POK-03 a failing source is reported for that species and the run goes on with the others (never all or nothing)", async () => {
    const other = { latinName: "Ficus elastica", lookupName: "Ficus elastica" };
    const { client, seen } = sourcesOf({
      summaries: { "de:Ficus benjamina": summary(UPLOAD), "de:Ficus elastica": summary(UPLOAD) },
    });
    const { store, saved } = storeOf([FICUS, other]);
    let commonsCalls = 0;
    const flaky: SourceClient = {
      async get(r) {
        if (r.source === "commons" && (commonsCalls += 1) === 1)
          return failed(appError("source.rate_limited"));
        return client.get(r);
      },
    };
    const r = await runImageBackfill({
      names: names("Ficus benjamina", "Ficus elastica"),
      store,
      sources: flaky,
      now: NOW,
      write: true,
    });
    expect(r.counts).toMatchObject({ failed: 1, stored: 1 });
    expect(r.reports.map((x) => x.outcome)).toEqual([
      { status: "failed", code: "source.rate_limited" },
      { status: "stored", license: "CC-BY-SA-4.0" },
    ]);
    expect([...saved.keys()]).toEqual(["Ficus elastica"]);
    expect(seen.length).toBeGreaterThan(0);
  });

  it("US-POK-03 a source that fails for Wikipedia is reported too", async () => {
    const { result } = run({ ...withArticle, failing: "wikipedia" });
    expect((await result).reports[0]?.outcome).toEqual({
      status: "failed",
      code: "source.unavailable",
    });
  });

  it("US-POK-03 a rerun only asks the species that still have no picture (idempotent)", async () => {
    const world = withArticle;
    const { client, seen } = sourcesOf(world);
    const { store, saved } = storeOf([FICUS]);
    const deps = { names: names("Ficus benjamina"), store, sources: client, now: NOW, write: true };
    expect((await runImageBackfill(deps)).counts.stored).toBe(1);
    const asked = seen.length;
    const again = await runImageBackfill(deps);
    expect(again.reports).toEqual([]);
    expect(again.counts.stored).toBe(0);
    expect(seen.length).toBe(asked);
    expect(saved.size).toBe(1);
  });

  it("US-POK-03 the dry run asks the sources, reports what it would store and writes nothing", async () => {
    const { result, saved, seen } = run(withArticle, [FICUS], { write: false });
    const r = await result;
    expect(r.reports[0]?.outcome).toEqual({ status: "would_store", license: "CC-BY-SA-4.0" });
    expect(r.counts).toMatchObject({ would_store: 1, stored: 0 });
    expect(saved.size).toBe(0);
    expect(seen.some((q) => q.source === "commons")).toBe(true);
  });

  it("US-POK-03 reports each species as it ends, for a live log", async () => {
    const { client } = sourcesOf(withArticle);
    const { store } = storeOf([FICUS]);
    const lines: string[] = [];
    await runImageBackfill({
      names: names("Ficus benjamina"),
      store,
      sources: client,
      now: NOW,
      write: true,
      onReport: (x) => lines.push(`${x.latinName}: ${x.outcome.status}`),
    });
    expect(lines).toEqual(["Ficus benjamina: stored"]);
  });
});

describe("US-POK-03 the picture backfill is ordered only when species lack a picture", () => {
  const order = () => {
    const calls: [string, string][] = [];
    return { calls, order: async (type: string, key: string) => void calls.push([type, key]) };
  };

  it("US-POK-03 queues one job under one dedupe key when a species has no stored picture", async () => {
    const { store } = storeOf([FICUS]);
    const o = order();
    expect(
      await orderImageBackfill({ names: names("Ficus benjamina"), store, order: o.order }),
    ).toBe("queued");
    expect(o.calls).toEqual([["pokedex.backfill_images", "images"]]);
  });

  it("US-POK-03 queues nothing when every species has a picture or the catalog is empty", async () => {
    const { store, saved } = storeOf([FICUS]);
    saved.set("Ficus benjamina", {} as TaxonImage);
    const o = order();
    expect(
      await orderImageBackfill({ names: names("Ficus benjamina"), store, order: o.order }),
    ).toBe("up_to_date");
    expect(await orderImageBackfill({ names: names(), store, order: o.order })).toBe("up_to_date");
    expect(o.calls).toEqual([]);
  });
});

describe("US-POK-03 a run of the job asks one slice of the species", () => {
  const species = ["Aloe vera", "Crassula ovata", "Ficus benjamina"].map((n) => ({
    latinName: n,
    lookupName: n,
  }));

  it("US-POK-03 the next run goes on behind the slice, so species without a picture never starve the rest", async () => {
    const { client, seen } = sourcesOf(withArticle);
    const { store, saved } = storeOf(species);
    const ordered: { after: string; asked: number }[] = [];
    const runAfter = (after: string | null) =>
      runImageBackfill({
        names: names(...species.map((s) => s.latinName)),
        store,
        sources: client,
        now: NOW,
        write: true,
        window: {
          after,
          size: 2,
          orderRest: async (next) => void ordered.push({ after: next, asked: seen.length }),
        },
      });
    const first = await runAfter(null);
    expect(first.reports.map((r) => r.latinName)).toEqual(["Aloe vera", "Crassula ovata"]);
    expect(first.counts).toMatchObject({ no_article: 2, stored: 0 });
    // Ordered before the first request: a run that fails cannot end the pass.
    expect(ordered).toEqual([{ after: "Crassula ovata", asked: 0 }]);
    const second = await runAfter("Crassula ovata");
    expect(second.reports.map((r) => r.latinName)).toEqual(["Ficus benjamina"]);
    expect([...saved.keys()]).toEqual(["Ficus benjamina"]);
    expect(ordered).toHaveLength(1);
  });
});

describe("US-POK-03 US-WUN-04 the catalog shows the licenses that the wish image may store", () => {
  it.each([
    ["CC BY-SA 4.0", "CC-BY-SA-4.0"],
    ["cc by-sa 4.0", "CC-BY-SA-4.0"],
    [" CC  BY-SA 3.0 ", "CC-BY-SA-3.0"],
    ["CC BY-SA 3.0 de", "CC-BY-SA-3.0-DE"],
    ["CC BY-SA 2.5", "CC-BY-SA-2.5"],
    ["CC BY 2.0", "CC-BY-2.0"],
    ["CC BY 4.0", "CC-BY-4.0"],
    ["CC0", "CC0-1.0"],
    ["CC0 1.0", "CC0-1.0"],
    ["Public domain", "PD"],
    ["PD-old-70", "PD"],
  ])("%s is %s", (name, id) => expect(imageLicenseOf(name)).toBe(id));

  it.each(["CC BY-NC 4.0", "CC BY-ND 4.0", "CC BY-NC-SA 2.0", "GFDL", "Fair use", ""])(
    "%j is not free",
    (name) => expect(imageLicenseOf(name)).toBeNull(),
  );

  it("US-POK-03 the author is plain text of at most 100 characters, else unknown", () => {
    expect(creditAuthor("Anna Beispiel")).toBe("Anna Beispiel");
    expect(creditAuthor("A".repeat(100))).toBe("A".repeat(100));
    expect(creditAuthor("A".repeat(101))).toBeNull();
    expect(creditAuthor("")).toBeNull();
  });
});
