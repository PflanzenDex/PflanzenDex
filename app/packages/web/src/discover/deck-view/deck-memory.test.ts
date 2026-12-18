// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DECK_POSITION_KEY,
  clearDeckPosition,
  readDeckPosition,
  recallDeckPlace,
  rememberDeckPlace,
  saveDeckPosition,
} from "./deck-memory";

describe("US-QS-32 the deck remembers where the page of a card was opened", () => {
  it("US-QS-32 a place is found again by the history entry of the list, and a fresh entry has none", () => {
    rememberDeckPlace("entry-a", { deck: 2, species: "Aloe vera" });
    expect(recallDeckPlace("entry-a")).toEqual({ deck: 2, species: "Aloe vera" });
    expect(recallDeckPlace("entry-b")).toBeNull();
  });

  it("US-QS-32 a place read twice stays (a second mount, StrictMode, finds it again) and the latest note wins", () => {
    rememberDeckPlace("entry-c", { deck: 1, species: "Ficus lyrata" });
    expect(recallDeckPlace("entry-c")).toEqual(recallDeckPlace("entry-c"));
    rememberDeckPlace("entry-c", { deck: 1, species: "Hoya carnosa" });
    expect(recallDeckPlace("entry-c")?.species).toBe("Hoya carnosa");
  });

  it("US-QS-32 the memory is small: the oldest places go once more than twenty are kept", () => {
    for (let i = 0; i < 25; i += 1) rememberDeckPlace(`many-${i}`, { deck: 1, species: `S ${i}` });
    expect(recallDeckPlace("many-0")).toBeNull();
    expect(recallDeckPlace("many-24")?.species).toBe("S 24");
  });
});

describe("US-ENT-01 the deck position stays on this device, per account", () => {
  const key = (account: string) => `${DECK_POSITION_KEY}.${account}`;
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("US-ENT-01 the species of the card in front is read back for the same account on the same day", () => {
    saveDeckPosition("acc-1", "2026-12-18", "Aloe vera");
    expect(readDeckPosition("acc-1", "2026-12-18")).toBe("Aloe vera");
  });

  it("US-ENT-01 the position is never read for another account, and each account keeps its own", () => {
    saveDeckPosition("acc-1", "2026-12-18", "Aloe vera");
    expect(readDeckPosition("acc-2", "2026-12-18")).toBeNull();
    saveDeckPosition("acc-2", "2026-12-18", "Hoya carnosa");
    expect(readDeckPosition("acc-1", "2026-12-18")).toBe("Aloe vera");
    expect(readDeckPosition("acc-2", "2026-12-18")).toBe("Hoya carnosa");
  });

  it("US-ENT-01 a position of another local day is not used: the deck of today starts at its first card (FR-ENT-05)", () => {
    saveDeckPosition("acc-1", "2026-12-17", "Aloe vera");
    expect(readDeckPosition("acc-1", "2026-12-18")).toBeNull();
  });

  it("US-ENT-01 a record that is damaged or has another shape is no position", () => {
    for (const raw of [
      "not json",
      "null",
      "[]",
      '{"day":"2026-12-18"}',
      '{"species":"Aloe vera"}',
      '{"day":18,"species":"Aloe vera"}',
      '{"day":"2026-12-18","species":""}',
      '{"day":"2026-12-18","species":7}',
    ]) {
      window.localStorage.setItem(key("acc-1"), raw);
      expect(readDeckPosition("acc-1", "2026-12-18")).toBeNull();
    }
  });

  it("US-ENT-01 a cleared position is gone", () => {
    saveDeckPosition("acc-1", "2026-12-18", "Aloe vera");
    clearDeckPosition("acc-1");
    expect(readDeckPosition("acc-1", "2026-12-18")).toBeNull();
    expect(window.localStorage.getItem(key("acc-1"))).toBeNull();
  });

  it("US-ENT-01 · P-10 a device that cannot read or keep the position gives the first card and does not throw", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readDeckPosition("acc-1", "2026-12-18")).toBeNull();
    expect(() => saveDeckPosition("acc-1", "2026-12-18", "Aloe vera")).not.toThrow();
    expect(() => clearDeckPosition("acc-1")).not.toThrow();
  });
});
