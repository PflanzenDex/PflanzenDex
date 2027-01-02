import { describe, expect, it } from "vitest";
import type { Species } from "../types";
import { speciesHints } from "./hints";

// A species read model with the fields the hints read; the rest of the details do not matter here.
const entry = (values: Partial<Species>): Species =>
  ({
    latinName: "Philodendron",
    genus: "Philodendron",
    epithet: null,
    cultivar: null,
    reviewStatus: "curated",
    own: false,
    ...values,
  }) as Species;

const CULTIVAR_TEXT = "Diese Sorte ist keiner Art zugeordnet. Sie zählt nicht als Pokédex-Fang.";
const CULTIVAR_ACTION = "Du kannst sie trotzdem als Pflanze anlegen.";
const GENUS_TEXT =
  "Nur die Gattung ist angegeben. Ein solcher Eintrag zählt nicht als Pokédex-Fang.";
const GENUS_ACTION = "Kennst du die genaue Art, schlage sie mit Epitheton vor.";
const OWN_CULTIVAR_TEXT =
  "Deine Sorte wurde geprüft und freigegeben und ist jetzt für alle sichtbar. Sie ist keiner Art zugeordnet und zählt nicht als Pokédex-Fang.";
const OWN_GENUS_TEXT =
  "Dein Eintrag wurde geprüft und freigegeben und ist jetzt für alle sichtbar. Nur die Gattung ist angegeben, deshalb zählt er nicht als Pokédex-Fang.";

describe("US-VAR-01 hints of my own approved entry without species epithet", () => {
  const own = (values: Partial<Species>) =>
    speciesHints(entry({ reviewStatus: "reviewed", own: true, ...values }));

  it("US-VAR-01 my approved cultivar without species gets one hint that does not say it counts", () => {
    expect(own({ cultivar: "Pink Princess" })).toEqual([
      { text: OWN_CULTIVAR_TEXT, nextAction: CULTIVAR_ACTION },
    ]);
  });

  it("US-VAR-01 my approved genus entry gets one hint that does not say it counts", () => {
    expect(own({})).toEqual([{ text: OWN_GENUS_TEXT, nextAction: GENUS_ACTION }]);
  });

  it("US-VAR-01 my approved entry with its species epithet still says that it counts", () => {
    const hints = own({ cultivar: "Massangeana", epithet: "fragrans" });
    expect(hints).toHaveLength(1);
    expect(hints[0]?.text).toContain("zählt im Pokédex");
  });

  it("US-VAR-01 a curated own cultivar without species keeps the hint of an approved one", () => {
    expect(own({ cultivar: "Pink Princess", reviewStatus: "curated" })).toEqual([
      { text: CULTIVAR_TEXT, nextAction: CULTIVAR_ACTION },
    ]);
  });
});

describe("US-VAR-01 hints of a cultivar without species (owner decision 2026-12-31)", () => {
  it("US-VAR-01 a curated cultivar without epithet says it has no species and can be kept as a plant", () => {
    expect(speciesHints(entry({ cultivar: "Pink Princess", reviewStatus: "curated" }))).toEqual([
      { text: CULTIVAR_TEXT, nextAction: CULTIVAR_ACTION },
    ]);
  });

  it("US-VAR-01 a reviewed cultivar without epithet gets the same hint", () => {
    expect(speciesHints(entry({ cultivar: "Pink Princess", reviewStatus: "reviewed" }))).toEqual([
      { text: CULTIVAR_TEXT, nextAction: CULTIVAR_ACTION },
    ]);
  });

  it("US-VAR-01 an unapproved cultivar without epithet keeps the genus text", () => {
    const hints = speciesHints(
      entry({ cultivar: "Pink Princess", reviewStatus: "proposal", own: true }),
    );
    expect(hints).toContainEqual({ text: GENUS_TEXT, nextAction: GENUS_ACTION });
    expect(hints.map((h) => h.text)).not.toContain(CULTIVAR_TEXT);
  });

  it("US-VAR-01 a genus entry without cultivar keeps the genus text", () => {
    expect(speciesHints(entry({ reviewStatus: "curated" }))).toEqual([
      { text: GENUS_TEXT, nextAction: GENUS_ACTION },
    ]);
  });

  it("US-VAR-01 a cultivar with its species has no epithet hint", () => {
    expect(
      speciesHints(
        entry({ cultivar: "Massangeana", epithet: "fragrans", reviewStatus: "curated" }),
      ),
    ).toEqual([]);
  });
});
