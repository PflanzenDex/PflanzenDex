import { describe, expect, it } from "vitest";
import { ERROR_TEXTS } from "../../../../kernel";
import { LIGHT_LIMITS } from "../../../../light";
import { SPECIMEN_LIMITS } from "../../../shared/types";
import type { ParsedRow } from "../../types";
import { checkRow } from "./checks";

// US-BES-18 (issue 1948): the checks of one row name their column and cell, and the German texts name the limits they check.
const row = (over: Partial<ParsedRow>): ParsedRow => ({
  line: 2,
  species: "Monstera deliciosa",
  nickname: null,
  location: null,
  purchaseDate: { kind: "absent" },
  notes: null,
  ...over,
});
const reasonsOf = (over: Partial<ParsedRow>, today = "2026-11-07") =>
  checkRow(row(over), today, []).reasons;

describe("US-BES-18 the reasons of a row name the cell they are about", () => {
  it("US-BES-18 a value of the limit is clean; one character more gets the reason with its column", () => {
    const marker = SPECIMEN_LIMITS.marker.max;
    const location = LIGHT_LIMITS.name.max;
    expect(reasonsOf({ nickname: "m".repeat(marker), location: "l".repeat(location) })).toEqual([]);
    expect(reasonsOf({ nickname: "m".repeat(marker + 1) }).map((r) => [r.code, r.field])).toEqual([
      ["import.marker_too_long", "nickname"],
    ]);
    expect(reasonsOf({ location: "l".repeat(location + 1) }).map((r) => [r.code, r.field])).toEqual(
      [["import.location_too_long", "location"]],
    );
  });

  it("US-BES-18 the notes are counted in characters and never quoted", () => {
    const limit = SPECIMEN_LIMITS.notes.max;
    expect(reasonsOf({ notes: "🌱".repeat(limit) })).toEqual([]);
    expect(reasonsOf({ notes: "n".repeat(limit + 1) })).toEqual([
      { code: "import.notes_too_long", field: "notes" },
    ]);
  });

  it("US-BES-18 a date of today is clean, tomorrow is in the future, 1900-01-01 is clean and the day before is invalid", () => {
    const iso = (value: string, raw = value) => ({ kind: "iso" as const, value, raw });
    expect(reasonsOf({ purchaseDate: iso("2026-11-07") })).toEqual([]);
    expect(reasonsOf({ purchaseDate: iso("1900-01-01") })).toEqual([]);
    expect(reasonsOf({ purchaseDate: iso("2026-11-08", "08.11.2026") })).toEqual([
      { code: "import.date_in_future", field: "purchaseDate", value: "08.11.2026" },
    ]);
    expect(reasonsOf({ purchaseDate: iso("1899-12-31") })).toEqual([
      { code: "import.date_invalid", field: "purchaseDate", value: "1899-12-31" },
    ]);
    expect(reasonsOf({ purchaseDate: { kind: "invalid", raw: "gestern" } })).toEqual([
      { code: "import.date_invalid", field: "purchaseDate", value: "gestern" },
    ]);
  });

  it("US-BES-18 a cell of 22 characters is quoted whole, one more is cut to 22 and an ellipsis", () => {
    const whole = "k".repeat(22);
    expect(reasonsOf({ location: "?".repeat(22) })[0]?.value).toBe("?".repeat(22));
    expect(reasonsOf({ location: `${whole}!` })).toEqual([]);
    expect(reasonsOf({ location: "?".repeat(23) })[0]?.value).toBe(`${"?".repeat(22)} …`);
  });

  it("US-BES-18 a cut never ends in a space before the ellipsis", () => {
    const cell = `${"a".repeat(21)} ${"?".repeat(10)}`;
    expect(reasonsOf({ location: cell.replaceAll("a", "?") })[0]?.value).toBe(
      `${"?".repeat(21)} …`,
    );
  });
});

describe("US-BES-18 the German texts of the import reasons say the limits the checks use and quote the cell", () => {
  it("US-BES-18 the numbers in the texts are the limits of the checks", () => {
    expect(ERROR_TEXTS["import.marker_too_long"]).toContain(
      `${SPECIMEN_LIMITS.marker.max} Zeichen`,
    );
    expect(ERROR_TEXTS["import.location_too_long"]).toContain(`${LIGHT_LIMITS.name.max} Zeichen`);
    const notes = SPECIMEN_LIMITS.notes.max.toLocaleString("de-DE");
    expect(ERROR_TEXTS["import.notes_too_long"]).toContain(`${notes} Zeichen`);
    expect(ERROR_TEXTS["import.date_invalid"]).toContain("ab 1900");
  });

  it("US-BES-18 a text quotes the cell with {value} exactly when its reason carries one (the notes and the empty species are not quoted)", () => {
    const quoted = [
      "import.species_not_found",
      "import.species_candidates",
      "import.date_invalid",
      "import.date_in_future",
      "import.marker_too_long",
      "import.location_too_long",
      "import.location_symbols_only",
    ] as const;
    const plain = [
      "import.species_missing",
      "import.notes_too_long",
      "import.duplicate_row",
    ] as const;
    for (const code of quoted) expect(ERROR_TEXTS[code]).toContain("„{value}“");
    for (const code of plain) expect(ERROR_TEXTS[code]).not.toContain("{value}");
  });
});
