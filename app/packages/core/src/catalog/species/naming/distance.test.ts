import { describe, expect, it } from "vitest";
import { editDistanceWithin, NEAR_SPELLING_MAX_DISTANCE } from "./distance";

describe("US-BES-10 Q-164 near-spelling distance", () => {
  it("US-BES-10 Q-164 counts one insert, delete or replace as 1", () => {
    expect(editDistanceWithin("aloe verra", "aloe vera", 2)).toBe(1);
    expect(editDistanceWithin("aloe vera", "aloe vea", 2)).toBe(1);
    expect(editDistanceWithin("aloe vera", "aloe vraa", 2)).toBe(2);
  });

  it("US-BES-10 Q-164 equal names are at distance 0", () => {
    expect(editDistanceWithin("aloe vera", "aloe vera", 2)).toBe(0);
    expect(editDistanceWithin("", "", 2)).toBe(0);
  });

  it("US-BES-10 Q-164 names far apart are no near-spelling match, the length gap alone rules out long shifts", () => {
    expect(editDistanceWithin("aloe", "aloe vera", NEAR_SPELLING_MAX_DISTANCE)).toBeNull();
    expect(
      editDistanceWithin("aloe vera", "agave americana", NEAR_SPELLING_MAX_DISTANCE),
    ).toBeNull();
    expect(editDistanceWithin("abc", "xyz", 2)).toBeNull();
  });

  it("US-BES-10 Q-164 the limit is inclusive: distance 2 is a match, 3 is not", () => {
    expect(editDistanceWithin("abcd", "abef", 2)).toBe(2);
    expect(editDistanceWithin("abcd", "xyzw", 2)).toBeNull();
    expect(editDistanceWithin("abcdef", "abxdgf", 2)).toBe(2);
    expect(editDistanceWithin("abcdef", "axyzdef", 2)).toBeNull();
  });
});
