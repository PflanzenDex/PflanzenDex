// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import type { NoSuggestions, Suggestion, SuggestionDeck } from "@pflanzendex/core";
import { afterEach, describe, expect, it } from "vitest";
import { todayLocal } from "@/shared/data";
import { readDeckPosition, saveDeckPosition } from "@/shared/platform/browser/deck-position";
import { recallDeckPlace, rememberDeckPlace, useDeckStart, useFrontCard } from "./deck-memory";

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

describe("US-ENT-01 the position of the deck follows the deck and the account", () => {
  const TODAY = todayLocal();
  const cards = (...names: string[]) => names.map((species) => ({ species }) as Suggestion);
  const deckOf = (names: string[], empty: NoSuggestions | null = null): SuggestionDeck => ({
    deck: 1,
    suggestions: cards(...names),
    empty,
    zoneFilter: null,
  });
  const NO_ZONE_CARD: NoSuggestions = {
    reason: "all_decided",
    text: "Keine neuen Vorschläge.",
    nextAction: "Schlage eine neue Art vor.",
  };
  afterEach(() => window.localStorage.clear());

  it("US-ENT-01 the front card is kept under the account, and nothing is kept without one", () => {
    renderHook(() => useFrontCard(deckOf(["Aloe vera", "Hoya carnosa"]), 1, undefined));
    expect(window.localStorage.length).toBe(0);
    renderHook(() => useFrontCard(deckOf(["Aloe vera", "Hoya carnosa"]), 1, "acc-1"));
    expect(readDeckPosition("acc-1", TODAY)).toBe("Hoya carnosa");
  });

  it("US-ENT-01 only the end of a deck with cards drops the position", () => {
    saveDeckPosition("acc-1", TODAY, "Hoya carnosa");
    renderHook(() => useFrontCard(deckOf(["Aloe vera", "Hoya carnosa"]), 2, "acc-1"));
    expect(readDeckPosition("acc-1", TODAY)).toBeNull();
  });

  it("US-ENT-01 an empty deck for another reason (a zone with no suggestions) leaves the position where it is", () => {
    saveDeckPosition("acc-1", TODAY, "Hoya carnosa");
    const { rerender } = renderHook(({ deck }) => useFrontCard(deck, 0, "acc-1"), {
      initialProps: { deck: deckOf([], NO_ZONE_CARD) },
    });
    expect(readDeckPosition("acc-1", TODAY)).toBe("Hoya carnosa");
    rerender({ deck: { ...deckOf([], { ...NO_ZONE_CARD, reason: "catalog_empty" }) } });
    expect(readDeckPosition("acc-1", TODAY)).toBe("Hoya carnosa");
  });

  it("US-ENT-01 an account id that arrives late is read again, once, for the deck the visit opened with", () => {
    saveDeckPosition("acc-1", TODAY, "Aloe vera");
    const { result, rerender } = renderHook(
      ({ account, deck }: { account: string | undefined; deck: number }) =>
        useDeckStart(account, null, deck),
      { initialProps: { account: undefined as string | undefined, deck: 1 } },
    );
    expect(result.current).toBeNull();
    rerender({ account: "acc-1", deck: 1 });
    expect(result.current).toBe("Aloe vera");
    // A new deck ("Neuer Stapel") never starts at the kept card, and the record of another account is never read.
    rerender({ account: "acc-1", deck: 2 });
    expect(result.current).toBeNull();
    rerender({ account: "acc-2", deck: 2 });
    expect(result.current).toBeNull();
  });

  it("US-ENT-01 the place of the page the keeper came back from wins over the kept card (US-QS-32)", () => {
    saveDeckPosition("acc-1", TODAY, "Aloe vera");
    const { result } = renderHook(() =>
      useDeckStart("acc-1", { deck: 1, species: "Hoya carnosa" }, 1),
    );
    expect(result.current).toBe("Hoya carnosa");
  });
});
