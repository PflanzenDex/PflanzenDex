import { describe, expect, it } from "vitest";
import { recallDeckPlace, rememberDeckPlace } from "./deck-memory";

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
