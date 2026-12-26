import { describe, expect, it } from "vitest";
import { nameHasSize, potCurrentItemText, potFactText, potItemText as itemText } from "./pot-text";

/** The text as the keeper reads it: the unit follows its number with a no-break space, which reads as a space. */
const potItemText = (pot: Parameters<typeof itemText>[0]) =>
  itemText(pot).replaceAll("\u00a0", " ");

const pot = (name: string, diameterCm: number | null) => ({ id: "p", name, diameterCm });

describe("US-QS-32 · #1967 F-0196 · Q14 a pot whose name already ends with its size is not followed by it again", () => {
  it("US-QS-32 the size at the end of the name, with or without a space, is the size of the pot", () => {
    expect(nameHasSize(pot("Terrakotta 24 cm", 24))).toBe(true);
    expect(nameHasSize(pot("Terrakotta 24cm", 24))).toBe(true);
    expect(nameHasSize(pot("TERRAKOTTA 24 CM", 24))).toBe(true);
    expect(nameHasSize(pot("Topf 12,5 cm", 12.5))).toBe(true);
    expect(potItemText(pot("Terrakotta 24 cm", 24))).toBe("Terrakotta 24 cm");
    expect(potCurrentItemText(pot("Terrakotta 24 cm", 24))).toBe(
      "Terrakotta 24 cm (bisheriger Topf)",
    );
  });

  it("US-QS-32 the match is on a word boundary: 'Topf 124 cm' is not a pot of 24 cm, and still shows its size", () => {
    expect(nameHasSize(pot("Topf 124 cm", 24))).toBe(false);
    expect(potItemText(pot("Topf 124 cm", 24))).toBe("Topf 124 cm · 24 cm");
    // A decimal tail is no boundary either: 5 cm is not the end of 12,5 cm.
    expect(nameHasSize(pot("Topf 12,5 cm", 5))).toBe(false);
    expect(nameHasSize(pot("Topf 12.5 cm", 5))).toBe(false);
  });

  it("US-QS-23 · #2200 the value of the row 'Topf' is name and size, without the size a name already holds", () => {
    expect(potFactText(pot("Terrakotta", 14)).replaceAll("\u00a0", " ")).toBe("Terrakotta, 14 cm");
    expect(potFactText(pot("Terrakotta 24 cm", 24))).toBe("Terrakotta 24 cm");
    expect(potFactText(pot("Terrakotta", null))).toBe("Terrakotta, Größe unbekannt");
  });

  it("US-QS-32 a size in the middle of the name, or an unknown size, never counts", () => {
    expect(nameHasSize(pot("24 cm Terrakotta", 24))).toBe(false);
    expect(nameHasSize(pot("Terrakotta", null))).toBe(false);
    expect(potItemText(pot("Terrakotta", null))).toBe("Terrakotta · Größe unbekannt");
  });
});
