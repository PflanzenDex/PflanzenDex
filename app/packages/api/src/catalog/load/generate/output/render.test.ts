// US-POK-02: the report counts every candidate, skip, fold and duplicate of the run, and its markdown shows each of them, so
// nothing disappears silently (P-10). The normalized catalog carries its schema and the rows of the run.
import { describe, expect, it } from "vitest";
import { NORMALIZED_SCHEMA, REPORT_SCHEMA, buildReport, normalizedCatalog } from "./render.ts";
import type { ReportInput } from "./render.ts";
import { renderMarkdown } from "./render-markdown.ts";
import { capPool } from "../pool/cap.ts";

const input: ReportInput = {
  generatedAt: "2026-12-18T10:05:00.000Z",
  collected: {
    candidates: [
      { name: "Monstera deliciosa", wikidataId: "Q101", refs: [], listedBy: [] },
      { name: "Efeutute", wikidataId: null, refs: [], listedBy: [] },
    ],
    skipped: [{ name: "Q999", reason: "no-latin-name", source: "wikidata" }],
    cultivarPages: [],
    houseplant: {
      id: "Q203834",
      url: "https://www.wikidata.org/wiki/Q203834",
      retrievedAt: "2026-12-18T10:00:00.000Z",
    },
    lists: [
      {
        role: "houseplant",
        kind: "list",
        lang: "de",
        title: "Zimmerpflanze",
        url: "https://de.wikipedia.org/wiki/Zimmerpflanze",
        retrievedAt: "2026-12-18T10:01:00.000Z",
        links: 2,
      },
    ],
    items: new Map(),
  },
  match: {
    matched: [],
    skipped: [
      { candidate: "Efeutute", reason: "unresolved", detail: null },
      { candidate: "Graslilie", reason: "higher-rank", detail: "Genus" },
    ],
  },
  pool: capPool([], new Map(), { gbifKeys: new Set(), nameKeys: new Set() }),
  startMatch: { matched: [], skipped: [] },
  startListNames: 3,
  cultivars: {
    cultivars: [],
    skipped: [{ name: "Q6002", reason: "not-variegated", wikidataId: "Q6002" }],
    examined: 2,
  },
  deduped: {
    species: [],
    cultivars: [],
    folded: [
      {
        target: "Dracaena trifasciata",
        folded: "Sansevieria trifasciata",
        reason: "same-gbif-key",
      },
      {
        target: "Monstera deliciosa",
        folded: "Monstera deliciosa Liebm.",
        reason: "same-name-key",
      },
    ],
    duplicatesOfStart: [
      {
        name: "Monstera deliciosa",
        gbifKey: 2868241,
        candidates: ["Monstera deliciosa"],
        via: "gbif-key",
      },
    ],
    cultivarFolded: [],
    cultivarUnlinked: ["Albo"],
  },
};

describe("the generation report (US-POK-02)", () => {
  it("counts the candidates, skips, folds, duplicates and cultivars of the run", () => {
    const report = buildReport(input);
    expect(report.schema).toBe(REPORT_SCHEMA);
    expect(report.counts).toMatchObject({
      candidates: 2,
      collectSkipped: 1,
      matched: 0,
      synonymsFolded: 1,
      sameNameKeyFolded: 1,
      duplicatesOfStart: 1,
      startListNames: 3,
      cultivarsExamined: 2,
      cultivarUnlinked: 1,
    });
    expect(report.skippedByReason).toEqual({ unresolved: 1, "higher-rank": 1 });
    expect(report.unresolved).toEqual(["Efeutute"]);
    expect(report.cultivarSkippedByReason).toEqual({ "not-variegated": 1 });
  });

  it("writes every skip, fold and duplicate into the markdown, so none is hidden (P-10)", () => {
    const lines = renderMarkdown(buildReport(input)).split("\n");
    expect(lines[0]).toBe(`# Catalog generation report (${REPORT_SCHEMA})`);
    expect(lines).toContain("| candidates (kept: a houseplant source lists them) | 2 |");
    expect(lines).toContain("| start list names (GBIF matched) | 3 (0) |");
    expect(lines).toContain("| higher-rank | 1 |");
    expect(lines).toContain("| not-variegated | 1 |");
    expect(lines).toContain("- Efeutute");
    expect(lines).toContain("- Sansevieria trifasciata -> Dracaena trifasciata (same-gbif-key)");
    expect(lines).toContain("- Monstera deliciosa (gbif-key; candidates: Monstera deliciosa)");
    expect(lines).toContain(
      "- de:Zimmerpflanze (houseplant, list, 2 links, https://de.wikipedia.org/wiki/Zimmerpflanze)",
    );
  });

  it("shows the pool cap in the report and the markdown: the limit, the counts and each tier (US-POK-02, P-10)", () => {
    const report = buildReport(input);
    expect(report.pool).toEqual({
      limit: 800,
      eligible: 0,
      startDuplicates: 0,
      keptSpecies: 0,
      cutSpecies: 0,
      keptNames: 0,
      tiers: {
        "1": { eligible: 0, kept: 0, cut: 0 },
        "2": { eligible: 0, kept: 0, cut: 0 },
        "3": { eligible: 0, kept: 0, cut: 0 },
      },
    });
    const lines = renderMarkdown(report).split("\n");
    expect(lines).toContain("| pool limit (species counted toward it) | 800 |");
    expect(lines).toContain("| pool species cut (listed in catalog-cut-off.json) | 0 |");
    expect(lines).toContain("| tier 2, German article (eligible / kept / cut) | 0 / 0 / 0 |");
  });

  it("writes the normalized catalog with its schema and the rows of the run (US-POK-02)", () => {
    const catalog = normalizedCatalog(input);
    expect(catalog).toEqual({
      schema: NORMALIZED_SCHEMA,
      generatedAt: "2026-12-18T10:05:00.000Z",
      species: [],
      cultivars: [],
    });
  });
});
