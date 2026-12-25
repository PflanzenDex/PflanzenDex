// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Suggestion } from "@pflanzendex/core";
import { DECK_POSITION_KEY, forgetDeckPositions, saveDeckCards } from "./deck-position";
import { readDeckCards } from "./deck-position.cards";

const card = (species: string): Suggestion => ({
  species,
  germanName: null,
  summary: "Ein Text.",
  summaryLanguage: "de",
  family: null,
  lightZone: 3,
  difficulty: 1,
  imageUrl: null,
  sourceUrl: null,
  attributes: {
    lightDescription: null,
    humidity: null,
    minTemperature: null,
    toxicToPets: null,
    growthSize: null,
  },
  reasons: ["Diese Art hast du noch nicht gefangen."],
  exploration: false,
});
const DAY = "2026-12-18";
const names = (account: string, day = DAY) =>
  readDeckCards(account, day)?.map((c) => c.species) ?? null;

describe("US-ENT-12 the cards in hand stay on this device, per account and day", () => {
  const key = (account: string) => `${DECK_POSITION_KEY}.${account}`;
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("US-ENT-12 the cards are read back in their order for the same account on the same day", () => {
    saveDeckCards("acc-1", DAY, [card("Aloe vera"), card("Hoya carnosa")]);
    expect(names("acc-1")).toEqual(["Aloe vera", "Hoya carnosa"]);
  });

  it("US-ENT-12 the cards are never read for another account, and each account keeps its own", () => {
    saveDeckCards("acc-1", DAY, [card("Aloe vera")]);
    expect(names("acc-2")).toBeNull();
    saveDeckCards("acc-2", DAY, [card("Hoya carnosa")]);
    expect(names("acc-1")).toEqual(["Aloe vera"]);
    expect(names("acc-2")).toEqual(["Hoya carnosa"]);
  });

  it("US-ENT-12 cards of another local day are not used (FR-ENT-05)", () => {
    saveDeckCards("acc-1", "2026-12-17", [card("Aloe vera")]);
    expect(names("acc-1")).toBeNull();
  });

  it("US-ENT-12 a record that is damaged or has another shape is no record", () => {
    for (const raw of [
      "not json",
      "null",
      "[]",
      `{"day":"${DAY}"}`,
      // The record of the earlier form kept one species.
      `{"day":"${DAY}","species":"Aloe vera"}`,
      `{"day":18,"cards":[]}`,
      `{"day":"${DAY}","cards":[]}`,
      `{"day":"${DAY}","cards":["Aloe vera"]}`,
      `{"day":"${DAY}","cards":[{"species":"Aloe vera"}]}`,
      `{"day":"${DAY}","cards":[{"species":"","attributes":{},"reasons":[]}]}`,
    ]) {
      window.localStorage.setItem(key("acc-1"), raw);
      expect(names("acc-1"), raw).toBeNull();
    }
  });

  it("US-ENT-12 keeping no card drops the record", () => {
    saveDeckCards("acc-1", DAY, [card("Aloe vera")]);
    saveDeckCards("acc-1", DAY, []);
    expect(window.localStorage.getItem(key("acc-1"))).toBeNull();
  });

  it("US-ENT-12 · P-10 a device that cannot read or keep the cards gives none and does not throw", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(names("acc-1")).toBeNull();
    expect(() => saveDeckCards("acc-1", DAY, [card("Aloe vera")])).not.toThrow();
    expect(() => saveDeckCards("acc-1", DAY, [])).not.toThrow();
  });
});

describe("US-ENT-12 sign-out drops the cards kept on the device", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("US-ENT-12 the cards of every account go, and nothing else on the device does", () => {
    saveDeckCards("acc-1", DAY, [card("Aloe vera")]);
    saveDeckCards("acc-2", DAY, [card("Hoya carnosa")]);
    window.localStorage.setItem("pflanzendex.other", "kept");
    window.localStorage.setItem("pflanzendex.deck-positions-of-others", "kept");
    forgetDeckPositions();
    expect(names("acc-1")).toBeNull();
    expect(names("acc-2")).toBeNull();
    expect(window.localStorage.getItem("pflanzendex.other")).toBe("kept");
    expect(window.localStorage.getItem("pflanzendex.deck-positions-of-others")).toBe("kept");
  });

  it("US-ENT-12 · P-10 a device whose storage throws gives no error when the cards are dropped", () => {
    saveDeckCards("acc-1", DAY, [card("Aloe vera")]);
    vi.spyOn(Storage.prototype, "key").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => forgetDeckPositions()).not.toThrow();
  });
});
