// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DECK_POSITION_KEY,
  clearDeckPosition,
  forgetDeckPositions,
  readDeckPosition,
  saveDeckPosition,
} from "./deck-position";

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

describe("US-ENT-01 sign-out drops the deck position of the device", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("US-ENT-01 the position of every account goes, and nothing else on the device does", () => {
    saveDeckPosition("acc-1", "2026-12-18", "Aloe vera");
    saveDeckPosition("acc-2", "2026-12-18", "Hoya carnosa");
    window.localStorage.setItem("pflanzendex.other", "kept");
    window.localStorage.setItem("pflanzendex.deck-positions-of-others", "kept");
    forgetDeckPositions();
    expect(readDeckPosition("acc-1", "2026-12-18")).toBeNull();
    expect(readDeckPosition("acc-2", "2026-12-18")).toBeNull();
    expect(window.localStorage.getItem("pflanzendex.other")).toBe("kept");
    expect(window.localStorage.getItem("pflanzendex.deck-positions-of-others")).toBe("kept");
  });

  it("US-ENT-01 · P-10 a device whose storage throws gives no error when the position is dropped", () => {
    saveDeckPosition("acc-1", "2026-12-18", "Aloe vera");
    vi.spyOn(Storage.prototype, "key").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => forgetDeckPositions()).not.toThrow();
  });
});
