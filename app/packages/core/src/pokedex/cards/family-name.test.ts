import { describe, expect, it } from "vitest";
import { collectorCards, type SpeciesFacts, type TaxonCardRow } from "./collector-cards";
import { familyName, germanFamilies } from "./family-name";

const row = (latinName: string, family: string | null): TaxonCardRow => ({
  latinName,
  genus: latinName.split(" ")[0] ?? latinName,
  family,
  order: null,
  summary: null,
  summaryLanguage: null,
  imageUrl: null,
  pageUrl: null,
  genusSpeciesCount: null,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null },
});
const facts = (latinName: string, extra: Partial<SpeciesFacts> = {}): SpeciesFacts => ({
  speciesId: `id-${latinName}`,
  latinName,
  germanName: null,
  difficulty: null,
  lightZone: null,
  ...extra,
});
const MORACEAE = { familyLatin: "Moraceae", familyGerman: "Maulbeergewächse" };

describe("US-POK-09 issue 1985 one family form: the German name, else the Latin one", () => {
  it("US-POK-09 issue 1985 P-08 names the German family, else the Latin one, else nothing", () => {
    expect(familyName("Maulbeergewächse", "Moraceae")).toBe("Maulbeergewächse");
    expect(familyName(null, "Moraceae")).toBe("Moraceae");
    expect(familyName("", "Moraceae")).toBe("Moraceae");
    expect(familyName(null, null)).toBeNull();
    expect(familyName(undefined, "")).toBeNull();
  });

  it("US-POK-09 issue 1985 takes the German name of a family from any approved species that states both names", () => {
    const names = germanFamilies([
      facts("Ficus lyrata"),
      facts("Morus alba", MORACEAE),
      facts("Aloe vera", { familyGerman: "Affodillgewächse" }),
      facts("Zamia furfuracea", { familyLatin: "Zamiaceae", familyGerman: null }),
    ]);
    // A German name without its Latin family names no family (P-08).
    expect([...names]).toEqual([["Moraceae", "Maulbeergewächse"]]);
  });

  it("US-POK-09 issue 1985 a card carries the German name of its family, also without a catalog species of its own", () => {
    const cards = collectorCards(
      [row("Ficus lyrata", "Moraceae"), row("Aloe vera", "Asphodelaceae"), row("Zea mays", null)],
      [facts("Morus alba", MORACEAE)],
      [],
    );
    expect(cards.map((c) => [c.species, c.family, c.familyGerman])).toEqual([
      ["Aloe vera", "Asphodelaceae", null],
      ["Ficus lyrata", "Moraceae", "Maulbeergewächse"],
      ["Zea mays", null, null],
    ]);
  });
});
