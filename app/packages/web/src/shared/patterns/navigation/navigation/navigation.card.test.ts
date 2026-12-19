import { describe, expect, it } from "vitest";
import { pageTitle } from "../nav-item";
import {
  MATCH_CARD_BASE,
  MATCH_CARD_PATTERN,
  isMatchCardPath,
  matchCardAddress,
  matchCardIdOfPath,
} from "./friends-address";
import {
  COLLECTION_CARD_BASE,
  DISCOVER_CARD_BASE,
  MATCH_PATH,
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

describe("US-TAU-01 · US-QS-32 the details of a match card ('Mehr') have a page address below the match deck", () => {
  it("US-TAU-01 · US-QS-32 the page lies one place below the deck, and its route pattern names the offer", () => {
    expect(MATCH_PATH).toBe("/friends/match");
    expect(MATCH_CARD_BASE).toBe("/friends/match/card");
    expect(MATCH_CARD_PATTERN).toBe("/friends/match/card/:offerId");
  });

  it("US-TAU-01 · US-QS-32 the address holds the id of the offer URI-encoded, and the path gives it back decoded", () => {
    expect(matchCardAddress("o1")).toBe("/friends/match/card/o1");
    expect(matchCardAddress("a b/c")).toBe("/friends/match/card/a%20b%2Fc");
    expect(matchCardIdOfPath("/friends/match/card/o1")).toBe("o1");
    expect(matchCardIdOfPath(matchCardAddress("a b/c"))).toBe("a b/c");
    expect(matchCardIdOfPath("/friends/match/card/o1/extra")).toBe("o1");
  });

  it("US-TAU-01 · SG-NAV-09 any other path, and an id that does not decode, names no offer", () => {
    for (const other of [
      "/friends/match",
      "/friends/match/help",
      "/friends/match/card",
      "/friends/match/card/",
      "/friends/exchange/offers/o1",
      "/discover/card/Aloe%20vera",
    ])
      expect(matchCardIdOfPath(other)).toBeNull();
    expect(matchCardIdOfPath("/friends/match/card/%E0%A4%A")).toBeNull();
  });

  it("US-TAU-01 · SG-NAV-09 a path below the card base is a match card path even when its id does not decode, so the page can say it is not there", () => {
    expect(isMatchCardPath("/friends/match/card/%E0%A4%A")).toBe(true);
    expect(isMatchCardPath("/friends/match/card/o1")).toBe(true);
    expect(isMatchCardPath("/friends/match")).toBe(false);
    expect(isMatchCardPath("/friends/match/help")).toBe(false);
    expect(isMatchCardPath("/discover/card/Aloe%20vera")).toBe(false);
  });

  it("US-TAU-01 · US-QS-09 the page has its own title in the tab, not the one of a friend's collection", () => {
    expect(viewTitle("/friends/match/card/o1")).toBe(pageTitle("Karte"));
    expect(viewTitle("/friends/match")).toBe(pageTitle("Passende Angebote"));
  });
});
