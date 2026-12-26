import { ERROR_TEXTS, type ConfirmResult, type PreviewRow } from "@pflanzendex/core";
import { describe, expect, it } from "vitest";
import { GENERIC_ERROR_TEXT } from "@/shared/lib/error-text";
import { factsText, faultyFirst, reasonText, summaryOf } from "./import-rows";

// US-BES-18 (issue 1948): the texts of the faulty rows, their order, and the account of every row of the file.
const row = (over: Partial<PreviewRow> & { line: number }): PreviewRow => ({
  state: "ready",
  species: { name: "", id: null, candidates: [], more: false },
  nickname: null,
  marker: null,
  specimenName: null,
  location: null,
  catchDate: null,
  notes: null,
  reasons: [],
  ...over,
});
const result = (over: Partial<ConfirmResult> = {}): ConfirmResult => ({
  created: [],
  skipped: [],
  refused: [],
  locationsCreated: [],
  unusedMarkers: [],
  ...over,
});

describe("US-BES-18 the text of a reason: the cell in place of {value}, the fact alone or fact and action", () => {
  it("US-BES-18 the full text fills the cell into the text of the code (owner wording, issue 1948)", () => {
    expect(reasonText({ code: "import.species_not_found", value: "Kaktus" })).toBe(
      "Art „Kaktus“ steht nicht im Katalog. Berichtige den Namen in der Datei.",
    );
    expect(reasonText({ code: "import.date_in_future", value: "08.11.2026" })).toBe(
      "Fangdatum „08.11.2026“ liegt in der Zukunft. Trage in der Datei heute oder ein früheres Datum ein.",
    );
    expect(reasonText({ code: "import.notes_too_long" })).toBe(
      "Die Notizen sind zu lang. Kürze sie in der Datei auf höchstens 2.000 Zeichen.",
    );
  });

  it("US-BES-18 the fact is the first sentence and names the cell; the action stays out of it", () => {
    expect(reasonText({ code: "import.marker_too_long", value: "Rot rot rot …" }, "fact")).toBe(
      "Kennzeichen „Rot rot rot …“ ist zu lang.",
    );
    expect(reasonText({ code: "import.species_missing" }, "fact")).toBe(
      "Die Spalte „Art“ ist leer.",
    );
    expect(reasonText({ code: "import.date_invalid", value: "gestern" }, "fact")).toBe(
      "Fangdatum „gestern“ ist kein gültiges Datum.",
    );
  });

  it("US-BES-18 the fact of a text with abbreviations and dots in numbers ends at the first full stop followed by a space", () => {
    // "TT.MM.JJJJ" and "2.000" hold dots without a space after: they do not end the sentence.
    expect(reasonText({ code: "import.date_invalid", value: "x" })).toContain(
      "TT.MM.JJJJ, ab 1900.",
    );
    expect(reasonText({ code: "import.notes_too_long" }, "fact")).toBe("Die Notizen sind zu lang.");
  });

  it("US-BES-18 a cell with a full stop, a dollar sign or a brace stays whole: it is filled in after the sentence is cut", () => {
    expect(
      reasonText({ code: "import.species_not_found", value: "Hoya sp. $& {value}" }, "fact"),
    ).toBe("Art „Hoya sp. $& {value}“ steht nicht im Katalog.");
    expect(reasonText({ code: "import.location_too_long", value: "A. B. C." })).toContain(
      "Standort „A. B. C.“ ist zu lang. Kürze",
    );
  });

  it("US-BES-18 a code without a full stop and space is its own fact; a code the page does not know has the generic text", () => {
    expect(reasonText({ code: "location.not_found" }, "fact")).toBe(
      ERROR_TEXTS["location.not_found"],
    );
    expect(reasonText({ code: "no.such_code" })).toBe(GENERIC_ERROR_TEXT);
    expect(reasonText({ code: "no.such_code" }, "fact")).toBe("Es ist ein Fehler aufgetreten.");
  });

  it("US-BES-18 every row reason text is a fact, a full stop, then what to do, and quotes the cell exactly where its reason carries one", () => {
    const rowCodes = Object.keys(ERROR_TEXTS).filter((code) =>
      /^import\.(species_|date_|marker_|location_|notes_|duplicate_)/.test(code),
    );
    expect(rowCodes).toHaveLength(10);
    for (const code of rowCodes) {
      const text = reasonText({ code, value: "ZELLE" });
      const fact = reasonText({ code, value: "ZELLE" }, "fact");
      expect(fact.endsWith("."), code).toBe(true);
      expect(text.startsWith(`${fact} `), code).toBe(true);
      expect(text.length, code).toBeGreaterThan(fact.length + 1);
      expect(text, code).not.toContain("{value}");
    }
  });

  it("US-BES-18 the facts of a row with several reasons are joined into one line", () => {
    expect(
      factsText([
        { code: "import.species_not_found", value: "Kaktus" },
        { code: "import.notes_too_long" },
      ]),
    ).toBe("Art „Kaktus“ steht nicht im Katalog. Die Notizen sind zu lang.");
  });
});

describe("US-BES-18 the faulty rows come first", () => {
  it("US-BES-18 faultyFirst keeps the file order inside both groups and changes nothing else", () => {
    const rows = [
      row({ line: 2 }),
      row({ line: 3, state: "flagged" }),
      row({ line: 4, state: "already_there" }),
      row({ line: 5, state: "flagged" }),
      row({ line: 6, state: "skipped" }),
    ];
    expect(faultyFirst(rows).map((r) => r.line)).toEqual([3, 5, 2, 4, 6]);
    expect(rows.map((r) => r.line)).toEqual([2, 3, 4, 5, 6]);
    expect(faultyFirst([])).toEqual([]);
  });
});

describe("US-BES-18 the result accounts for every row of the file", () => {
  const preview = [
    row({ line: 2, state: "skipped" }),
    row({ line: 3, state: "already_there" }),
    row({
      line: 4,
      state: "flagged",
      reasons: [{ code: "import.species_not_found", field: "species", value: "Kaktus" }],
    }),
    row({ line: 5 }),
    row({ line: 6 }),
    row({ line: 7 }),
  ];

  it("US-BES-18 created, already there (before and at the write), skipped and faulty (before and at the write) add up to the rows of the file", () => {
    const summary = summaryOf(
      preview,
      result({
        created: [{ line: 5, id: "a", name: "Pflanze 5" }],
        skipped: [{ line: 6 }],
        refused: [{ line: 7, code: "location.not_found" }],
      }),
    );
    expect(summary.counts).toEqual({ created: 1, alreadyThere: 2, skipped: 1, faulty: 2 });
    const total = Object.values(summary.counts).reduce((a, b) => a + b, 0);
    expect(total).toBe(preview.length);
  });

  it("US-BES-18 the list has the faulty rows first by line with their fact, then the created and the already there rows in file order", () => {
    const summary = summaryOf(
      preview,
      result({
        created: [{ line: 5, id: "a", name: "Pflanze 5" }],
        skipped: [{ line: 6 }],
        refused: [{ line: 7, code: "location.not_found" }],
      }),
    );
    expect(summary.outcomes).toEqual([
      { kind: "faulty", line: 4, fact: "Art „Kaktus“ steht nicht im Katalog." },
      { kind: "faulty", line: 7, fact: "Diesen Standort gibt es nicht." },
      { kind: "created", line: 5, name: "Pflanze 5" },
      { kind: "already", line: 6 },
    ]);
  });

  it("US-BES-18 without a preview the counts and the list come from the answer alone", () => {
    const summary = summaryOf(
      [],
      result({
        created: [{ line: 2, id: "a", name: "P" }],
        refused: [{ line: 3, code: "location.not_found" }],
      }),
    );
    expect(summary.counts).toEqual({ created: 1, alreadyThere: 0, skipped: 0, faulty: 1 });
    expect(summary.outcomes.map((o) => [o.kind, o.line])).toEqual([
      ["faulty", 3],
      ["created", 2],
    ]);
  });
});
