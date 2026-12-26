// @vitest-environment node
import { describe, expect, it } from "vitest";
import { entry, list, NOW, decidedEntry } from "./review.test-helpers";
import {
  ageText,
  batchMeta,
  decidedMeta,
  flagsOf,
  issueText,
  movedText,
  nameOrUnknown,
  proposalMeta,
  summaryText,
} from "./review-text";

describe("US-BES-10 the words of the Prüfliste", () => {
  it("US-BES-10 ages and summaries", () => {
    expect(ageText("2026-10-10T08:00:00Z", NOW)).toBe("heute");
    expect(ageText("2026-10-09T08:00:00Z", NOW)).toBe("vor 1 Tag");
    expect(ageText("2026-10-11T08:00:00Z", NOW)).toBe("heute");
    expect(summaryText(list([entry(), entry({}, "proposal", "c2")]), NOW)).toMatch(
      /2\soffene Vorschläge/,
    );
    expect(summaryText(list([], 0), NOW)).toBe("");
  });

  it("US-BES-10 flags: a name that is approved already has its own flag, apart from missing fields (P-09)", () => {
    const nameIssue = { field: "latinName" as const, reason: "name_approved" as const };
    const sourceIssue = { field: "source" as const, reason: "source_missing" as const };
    expect(flagsOf(entry({ issues: [nameIssue] }))).toEqual(["Name schon freigegeben"]);
    expect(flagsOf(entry({ issues: [sourceIssue] }))).toEqual(["Angaben fehlen"]);
    expect(flagsOf(entry({ issues: [nameIssue, sourceIssue] }))).toEqual([
      "Angaben fehlen",
      "Name schon freigegeben",
    ]);
    expect(flagsOf(entry())).toEqual([]);
  });

  it("US-BES-10 flags: AI marking, a possible duplicate and a near spelling are named", () => {
    expect(
      flagsOf(
        entry({
          aiCreated: true,
          similar: [{ id: "t1", latinName: "Aloe vera", matchedOn: "Aloe vera" }],
          nearSpelling: [{ id: "t2", latinName: "Aloe verra", distance: 1 }],
        }),
      ),
    ).toEqual(["KI-erstellt", "Mögliche Dublette", "Ähnliche Schreibweise"]);
  });

  it("US-BES-10 issues and moved references", () => {
    expect(issueText({ field: "etiolationSigns", reason: "missing" })).toContain("fehlt");
    expect(issueText({ field: "growthMeasure", reason: "missing" })).toBe("Wachstumsmaß fehlt");
    expect(issueText({ field: "latinName", reason: "name_approved" })).toContain(
      "Name schon freigegeben",
    );
    expect(movedText({ reviewCase: entry().reviewCase, moved: [] })).toContain("nichts");
    expect(
      movedText({
        reviewCase: entry().reviewCase,
        moved: [
          { kind: "specimen", moved: 1, kept: 0 },
          { kind: "other_kind", moved: 2, kept: 0 },
        ],
      }),
    ).toBe("1 Pflanze übernommen; 2 other_kind übernommen.");
  });

  it("US-BES-10 the meta lines name the kind and the age, or the decision and its day", () => {
    expect(proposalMeta(entry(), NOW)).toBe("Nutzervorschlag · vor 3 Tagen");
    expect(
      decidedMeta(decidedEntry({ decision: "rejected", decidedAt: "2026-10-09T10:00:00Z" })),
    ).toBe("Zurückgewiesen · 09.10.2026");
    expect(
      decidedMeta(
        decidedEntry({
          decision: "merged",
          mergedInto: "Aloe vera",
          decidedAt: "2026-10-09T10:00:00Z",
        }),
      ),
    ).toBe("Zusammengeführt mit Aloe vera · 09.10.2026");
    expect(batchMeta(entry({}, "curated", "b1"))).toBe(
      "Freigegeben · Betreiber-Charge · angelegt am 07.10.2026",
    );
  });

  it("US-BES-10 a name the reviewer may not read says so (P-08)", () => {
    expect(nameOrUnknown(null)).toBe("Name unbekannt");
    expect(nameOrUnknown("")).toBe("Name unbekannt");
    expect(nameOrUnknown("Aloe vera")).toBe("Aloe vera");
  });
});
