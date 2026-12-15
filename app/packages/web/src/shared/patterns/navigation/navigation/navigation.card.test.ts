import { describe, expect, it } from "vitest";
import { pageTitle } from "../nav-item";
import {
  COLLECTION_CARD_BASE,
  DISCOVER_CARD_BASE,
  SPECIES_MODE_ADDRESS,
  SUGGESTIONS_ADDRESS,
  cardIdOfPath,
  isCardPath,
  viewTitle,
} from "./navigation";

describe("US-QS-32 the details of a card ('Mehr') have a page address in the tab of the card", () => {
  it("US-QS-32 the bases are one place below each tab, and the lists the pages lead back to are the modes of the tabs", () => {
    expect(COLLECTION_CARD_BASE).toBe("/collection/card");
    expect(DISCOVER_CARD_BASE).toBe("/discover/card");
    expect(SPECIES_MODE_ADDRESS).toBe("/collection?view=species");
    expect(SUGGESTIONS_ADDRESS).toBe("/discover?view=suggestions");
  });

  it("US-QS-32 the address holds the scientific name URI-encoded, and the path gives it back decoded, in either tab", () => {
    expect(cardIdOfPath("/collection/card/Ficus%20benjamina")).toBe("Ficus benjamina");
    expect(cardIdOfPath("/discover/card/Aloe%20vera")).toBe("Aloe vera");
    expect(cardIdOfPath("/discover/card/Aloe%20vera/extra")).toBe("Aloe vera");
  });

  it("US-QS-32 · SG-NAV-09 any other path, and a name that does not decode, names no card", () => {
    for (const other of [
      "/collection",
      "/collection/card/",
      "/discover/card",
      "/collection/plant/p1",
      "/card/x",
    ])
      expect(cardIdOfPath(other)).toBeNull();
    expect(cardIdOfPath("/collection/card/%E0%A4%A")).toBeNull();
  });

  it("US-QS-32 · SG-NAV-09 a path below a card base is a card path even when its name does not decode, so the page can say it is not there", () => {
    expect(isCardPath("/collection/card/%E0%A4%A")).toBe(true);
    expect(isCardPath("/discover/card/Aloe%20vera")).toBe(true);
    expect(isCardPath("/collection/species/Aloe")).toBe(false);
    expect(isCardPath("/discover")).toBe(false);
  });

  it("US-QS-32 · US-QS-09 the page has its own title in the tab", () => {
    expect(viewTitle("/collection/card/Ficus%20benjamina")).toBe(pageTitle("Karte"));
    expect(viewTitle("/discover/card/Aloe%20vera")).toBe(pageTitle("Karte"));
  });
});
