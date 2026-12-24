import { appError, failed, ok } from "@pflanzendex/core";
import type {
  ImageCandidate,
  SourceClient,
  SourceOutcome,
  SourceRequest,
  TaxonImage,
  TaxonImageStore,
} from "@pflanzendex/core";
import { openPool, testOwnerUrl } from "@pflanzendex/db";
import { describe, expect, it } from "vitest";
import { describeTarget, lineOf, runTaxonImagesCli } from "./run-taxon-images";

// US-POK-03, FR-POK-07 (issue 2979): the operator command for the catalog pictures. The sources and the picture store are
// fakes, so no request leaves the test; the database connection is the real test database (the role check reads it).
const T = "2026-12-18T10:00:00.000Z";
const UPLOAD = "https://upload.wikimedia.org/wikipedia/commons/a/ab/Ficus_benjamina.jpg";
const FILE_PAGE = "https://commons.wikimedia.org/wiki/File:Ficus_benjamina.jpg";
const DB_URL = testOwnerUrl();
const DATABASE = describeTarget(DB_URL).database;

const found = (source: SourceRequest["source"], data: unknown) =>
  ok<SourceOutcome>({
    kind: "found",
    data,
    cached: false,
    provenance: { source, url: "https://x/" + source, retrievedAt: T },
  });
const missing = (source: SourceRequest["source"]) =>
  ok<SourceOutcome>({
    kind: "not_found",
    cached: false,
    provenance: { source, url: "https://x/" + source, retrievedAt: T },
  });

/** Wikipedia knows Ficus benjamina (a free Commons picture) and "Ficus lyrata" fails; every other name has no article. */
const sources: SourceClient & { readonly seen: SourceRequest[] } = {
  seen: [],
  async get(r) {
    this.seen.push(r);
    if (r.source === "wikipedia") {
      const title = decodeURIComponent(r.path.split("/").pop() ?? "");
      if (title === "Ficus_lyrata") return failed(appError("source.unavailable"));
      return title === "Ficus_benjamina" && r.language === "de"
        ? found("wikipedia", {
            wikibase_item: "Q1",
            extract: "Eine Art.",
            content_urls: { desktop: { page: "https://de.wikipedia.org/wiki/Ficus_benjamina" } },
            originalimage: { source: UPLOAD },
          })
        : missing("wikipedia");
    }
    if (r.source === "wikidata")
      return found("wikidata", {
        entities: {
          Q1: { claims: { P105: [{ mainsnak: { datavalue: { value: { id: "Q7432" } } } }] } },
        },
      });
    return found("commons", {
      query: {
        pages: {
          "1": {
            imageinfo: [
              {
                url: UPLOAD,
                descriptionurl: FILE_PAGE,
                extmetadata: {
                  LicenseShortName: { value: "CC BY-SA 4.0" },
                  Artist: { value: "Anna Beispiel" },
                },
              },
            ],
          },
        },
      },
    });
  },
};

function run(argv: string[], names: string[], options: { failSave?: boolean } = {}) {
  const lines: string[] = [];
  const saved: TaxonImage[] = [];
  const asked = sources.seen.length;
  const store: TaxonImageStore = {
    async missing(list): Promise<readonly ImageCandidate[]> {
      return list
        .filter((n) => !saved.some((s) => s.latinName === n))
        .map((n) => ({ latinName: n, lookupName: n }));
    },
    async save(image) {
      if (options.failSave) throw new Error("disk full");
      saved.push(image);
    },
  };
  const code = runTaxonImagesCli({
    argv,
    env: { DATABASE_URL: DB_URL, DB_ROLE_CHECK: "off" },
    openPool: (url) => openPool(url),
    sources,
    out: (line) => lines.push(line),
    now: () => new Date(T),
    dependencies: () => ({ names: { latinNames: async () => names }, store }),
  });
  return { code, lines, saved, requests: () => sources.seen.length - asked };
}

describe("US-POK-03 the picture backfill command", () => {
  it("US-POK-03 without --confirm it is a dry run: it asks the sources, lists each species and writes nothing", async () => {
    const r = run([], ["Ficus benjamina", "Nonexistus plantus"]);
    expect(await r.code).toBe(0);
    expect(r.saved).toEqual([]);
    expect(r.requests()).toBeGreaterThan(0);
    expect(r.lines).toContain("Ficus benjamina: would_store CC-BY-SA-4.0");
    expect(r.lines).toContain("Nonexistus plantus: no_article");
    expect(r.lines.some((l) => l.startsWith("Would store 1; no article 1;"))).toBe(true);
    expect(r.lines.at(-1)).toMatch(/^Dry run: nothing was written\. Requests were sent/);
    expect(r.lines.some((l) => l.includes(`${new URL(DB_URL).host}/${DATABASE} (dry run)`))).toBe(
      true,
    );
  });

  it("US-POK-03 --dry-run wins over --confirm", async () => {
    const r = run(["--dry-run", "--confirm", DATABASE], ["Ficus benjamina"]);
    expect(await r.code).toBe(0);
    expect(r.saved).toEqual([]);
  });

  it("US-POK-03 --confirm with the database name writes each picture with its license and author", async () => {
    const r = run(["--confirm", DATABASE], ["Ficus benjamina", "Nonexistus plantus"]);
    expect(await r.code).toBe(0);
    expect(r.saved).toEqual([
      {
        latinName: "Ficus benjamina",
        imageUrl: UPLOAD,
        fileUrl: FILE_PAGE,
        license: "CC-BY-SA-4.0",
        author: "Anna Beispiel",
        retrievedAt: T,
      },
    ]);
    expect(r.lines).toContain("Ficus benjamina: stored CC-BY-SA-4.0");
    expect(r.lines.at(-1)).toMatch(/^Done\. Species without a picture stay unknown/);
  });

  it("US-POK-03 a wrong database name is refused before any request or write", async () => {
    const r = run(["--confirm", "somewhere_else"], ["Ficus benjamina"]);
    expect(await r.code).toBe(1);
    expect(r.saved).toEqual([]);
    expect(r.requests()).toBe(0);
    expect(r.lines.join("\n")).toContain(`this database is "${DATABASE}"`);
  });

  it("US-POK-03 a species whose source failed is reported, the others are stored, and the exit code is 1", async () => {
    const r = run(["--confirm", DATABASE], ["Ficus lyrata", "Ficus benjamina"]);
    expect(await r.code).toBe(1);
    expect(r.saved.map((s) => s.latinName)).toEqual(["Ficus benjamina"]);
    expect(r.lines).toContain("Ficus lyrata: failed source.unavailable");
    expect(r.lines.some((l) => l.includes("failed 1."))).toBe(true);
  });

  it("US-POK-03 a store that fails stops the run with a line, and what was stored before stays", async () => {
    const r = run(["--confirm", DATABASE], ["Ficus benjamina"], { failSave: true });
    expect(await r.code).toBe(1);
    expect(r.lines.at(-1)).toBe("Failed: disk full. Pictures stored before stay; run it again.");
  });

  it("US-POK-03 refuses an unknown argument, a --confirm without a name and an unreadable address", async () => {
    const unknown = run(["--write"], ["Ficus benjamina"]);
    expect(await unknown.code).toBe(1);
    expect(unknown.lines[0]).toMatch(/^Unknown argument: --write\. Usage:/);
    const noName = run(["--confirm"], ["Ficus benjamina"]);
    expect(await noName.code).toBe(1);
    expect(noName.lines[0]).toMatch(/^--confirm needs the database name\./);
    const lines: string[] = [];
    const code = await runTaxonImagesCli({
      argv: [],
      env: { DATABASE_URL: "not a url" },
      openPool: () => {
        throw new Error("never opened");
      },
      sources,
      out: (l) => lines.push(l),
      now: () => new Date(T),
    });
    expect(code).toBe(1);
    expect(lines).toEqual([
      "DATABASE_URL cannot be parsed as a database URL (the value is not printed).",
    ]);
  });

  it("US-POK-03 a refused license is counted by name in the summary, so the owner can see what a wider list would give", async () => {
    const lines: string[] = [];
    const refusing: SourceClient = {
      get: async (r) =>
        r.source === "commons"
          ? found("commons", {
              query: {
                pages: {
                  "1": {
                    imageinfo: [
                      {
                        url: UPLOAD,
                        descriptionurl: FILE_PAGE,
                        extmetadata: { LicenseShortName: { value: "CC BY-NC 2.0" } },
                      },
                    ],
                  },
                },
              },
            })
          : sources.get(r),
    };
    await runTaxonImagesCli({
      argv: [],
      env: { DATABASE_URL: DB_URL, DB_ROLE_CHECK: "off" },
      openPool: (url) => openPool(url),
      sources: refusing,
      out: (l) => lines.push(l),
      now: () => new Date(T),
      dependencies: () => ({
        names: { latinNames: async () => ["Ficus benjamina"] },
        store: {
          missing: async (n) => n.map((x) => ({ latinName: x, lookupName: x })),
          save: async () => undefined,
        },
      }),
    });
    expect(lines).toContain('Ficus benjamina: license_not_allowed "CC BY-NC 2.0"');
    expect(lines).toContain("  1 x CC BY-NC 2.0");
  });

  it("US-POK-03 the line of a species names the accepted name when it differs from the catalog name", () => {
    expect(
      lineOf({
        latinName: "Sansevieria trifasciata",
        lookupName: "Dracaena trifasciata",
        outcome: { status: "no_image" },
      }),
    ).toBe("Sansevieria trifasciata (as Dracaena trifasciata): no_image");
  });
});
