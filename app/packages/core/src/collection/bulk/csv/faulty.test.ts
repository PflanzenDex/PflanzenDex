import { describe, expect, it } from "vitest";
import { faultyRowsCsv } from "./faulty";
import { parseImportCsv } from "./parse";

// US-BES-18 (issue 1948): the faulty rows come back as a file the keeper corrects and imports again.
const FILE = [
  "Art;Kennzeichen;Standort;Fangdatum;Notizen;Preis",
  "Monstera deliciosa;Lulu;Fenster;01.03.2026;ok;12",
  "Kaktusxyz;Rot;Balkon;31.02.2026;;3",
  "Ficus lyrata;;;;;",
  "Hoya;Pit;;2026-01-02;;",
].join("\n");

describe("US-BES-18 the faulty rows as a file to correct and import again (issue 1948)", () => {
  it("US-BES-18 the file has the header of the original file and only the rows of the given lines, in file order", () => {
    expect(faultyRowsCsv(FILE, [5, 3])).toBe(
      [
        '"Art";"Kennzeichen";"Standort";"Fangdatum";"Notizen";"Preis"',
        '"Kaktusxyz";"Rot";"Balkon";"31.02.2026";"";"3"',
        '"Hoya";"Pit";"";"2026-01-02";"";""',
      ].join("\n"),
    );
  });

  it("US-BES-18 a cell keeps its original text: the date format, spaces, unknown columns and empty cells", () => {
    const csv = faultyRowsCsv("Art,Fangdatum,Preis\n  Aloe  ,31.02.2026 ,x\n", [2]);
    expect(csv).toBe(['"Art","Fangdatum","Preis"', '"  Aloe  ","31.02.2026 ","x"'].join("\n"));
  });

  it("US-BES-18 the file keeps the separator of the original: a comma file stays a comma file", () => {
    const csv = faultyRowsCsv("Art,Notizen\nAloe,a;b\nHoya,c", [3]);
    expect(csv).toBe(['"Art","Notizen"', '"Hoya","c"'].join("\n"));
  });

  it("US-BES-18 a quote, the separator and a line break inside a cell stay inside the cell (round trip)", () => {
    const original = [
      "Art;Notizen",
      '"Aloe vera";"sagt ""hi""; und',
      'noch eine Zeile"',
      "Hoya;ok",
    ].join("\n");
    const csv = faultyRowsCsv(original, [2]);
    const again = parseImportCsv(csv);
    expect(again.ok).toBe(true);
    expect(again.ok && again.value.map((r) => [r.species, r.notes])).toEqual([
      ["Aloe vera", 'sagt "hi"; und\nnoch eine Zeile'],
    ]);
  });

  it("US-BES-18 the file reads back as the same rows: the faulty file imports again like the original did", () => {
    const original = parseImportCsv(FILE);
    const returned = parseImportCsv(faultyRowsCsv(FILE, [3, 5]));
    expect(original.ok && returned.ok).toBe(true);
    if (!original.ok || !returned.ok) return;
    expect(returned.value.map((r) => [r.species, r.nickname, r.location, r.purchaseDate])).toEqual(
      original.value
        .filter((r) => [3, 5].includes(r.line))
        .map((r) => [r.species, r.nickname, r.location, r.purchaseDate]),
    );
  });

  it("US-BES-18 a line after a multi-line cell is found by the line it starts on, as the preview names it", () => {
    const original = ["Art,Notizen", 'Aloe,"eins', 'zwei"', "Hoya,x"].join("\n");
    expect(faultyRowsCsv(original, [4])).toBe(['"Art","Notizen"', '"Hoya","x"'].join("\n"));
  });

  it("US-BES-18 a byte order mark of the original is dropped, a line that is not in the file is ignored, no line gives the header alone", () => {
    expect(faultyRowsCsv("﻿Art;Notizen\nAloe;x", [99])).toBe('"Art";"Notizen"');
    expect(faultyRowsCsv("﻿Art;Notizen\nAloe;x", [2])).toBe(
      ['"Art";"Notizen"', '"Aloe";"x"'].join("\n"),
    );
    expect(faultyRowsCsv(FILE, [])).toBe(
      '"Art";"Kennzeichen";"Standort";"Fangdatum";"Notizen";"Preis"',
    );
  });

  it("US-BES-18 a text that has no records gives an empty file, never a thrown error", () => {
    expect(faultyRowsCsv("", [2])).toBe("");
    expect(faultyRowsCsv('Art\n"offen', [2])).toBe("");
  });
});
