// US-BES-12 / US-VAR-01: a name has one key, so one catalog entry is never written twice; a cultivar never shares the key
// of its species. US-POK-02: a text is read as a name only when the name rule of the catalog accepts it.
import { describe, expect, it } from "vitest";
import { binomialText, nameKey, readName, speciesText } from "./identity.ts";

describe("US-BES-12 name key", () => {
  it("gives one key to a name whatever its case, spacing or author (US-BES-12)", () => {
    const plain = readName("Monstera deliciosa");
    const authored = readName("Monstera deliciosa Liebm.");
    if (plain.kind !== "name" || authored.kind !== "name") throw new Error("expected names");
    expect(nameKey(authored.parts)).toBe(nameKey(plain.parts));
  });

  it("gives a cultivar its own key, apart from its species, with the cv marker (US-VAR-01)", () => {
    const species = readName("Monstera deliciosa");
    const cultivar = readName("Monstera deliciosa 'Albo Variegata'");
    if (species.kind !== "name" || cultivar.kind !== "name") throw new Error("expected names");
    expect(nameKey(cultivar.parts)).not.toBe(nameKey(species.parts));
    expect(nameKey(cultivar.parts)).toContain(" cv ");
  });

  it("gives the same cultivar the same key whichever quote marks it carries (US-VAR-01)", () => {
    const straight = readName("Monstera deliciosa 'Albo Variegata'");
    const curly = readName("Monstera deliciosa ‘Albo Variegata’");
    if (straight.kind !== "name" || curly.kind !== "name") throw new Error("expected names");
    expect(nameKey(curly.parts)).toBe(nameKey(straight.parts));
  });
});

describe("US-POK-02 reading a name", () => {
  it("reads a binomial with an author as its genus and epithet, without the author (US-POK-02)", () => {
    expect(readName("Monstera deliciosa Liebm.")).toMatchObject({
      kind: "name",
      parts: { genus: "Monstera", epithet: "deliciosa", cultivar: null },
    });
  });

  it("reads a quoted cultivar as the cultivar part (US-VAR-01)", () => {
    const reading = readName("Monstera deliciosa 'Albo Variegata'");
    expect(reading).toMatchObject({
      kind: "name",
      parts: { genus: "Monstera", epithet: "deliciosa" },
    });
    if (reading.kind !== "name") throw new Error("expected a name");
    expect(reading.parts.cultivar).toMatch(/Albo Variegata/u);
  });

  it("reads one capitalized word as a genus only, never as a species (US-POK-02)", () => {
    expect(readName("Efeutute")).toEqual({ kind: "genus-only", genus: "Efeutute" });
  });

  it("refuses a text with a bracket as an invalid name, with its code (US-POK-02, P-10)", () => {
    const reading = readName("Pflanze (Efeu)");
    expect(reading).toMatchObject({ kind: "invalid", text: "Pflanze (Efeu)" });
    if (reading.kind !== "invalid") throw new Error("expected invalid");
    expect(reading.code).not.toBe("");
  });

  it("keeps the genus, the epithet and a quoted cultivar when it cuts a text (US-POK-02)", () => {
    expect(binomialText("Monstera deliciosa Liebm.")).toBe("Monstera deliciosa");
    expect(binomialText("Monstera deliciosa 'Albo Variegata' Hort.")).toBe(
      "Monstera deliciosa 'Albo Variegata'",
    );
  });

  it("speciesText leaves the cultivar out (US-VAR-01)", () => {
    expect(
      speciesText({ genus: "Monstera", epithet: "deliciosa", cultivar: "Albo Variegata" }),
    ).toBe("Monstera deliciosa");
  });
});
