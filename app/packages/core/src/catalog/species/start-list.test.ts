// US-POK-09 (issue 1985): notes the system writes as the source of a species are for the operator, no page prints them
// (Q-94).
import { describe, expect, it } from "vitest";
import { catalogSeedSource, isOperatorSourceNote, START_LIST_SOURCE } from "./start-list";

describe("US-POK-09 source notes of the system", () => {
  it("US-POK-09 knows the note of the start list and the note a catalog seed writes", () => {
    expect(isOperatorSourceNote(START_LIST_SOURCE)).toBe(true);
    expect(isOperatorSourceNote(catalogSeedSource("V001__start-list.json"))).toBe(true);
    expect(isOperatorSourceNote(catalogSeedSource("V002__houseplant-pool-1.json"))).toBe(true);
  });

  it("US-POK-09 keeps what a person entered as a source", () => {
    for (const entered of [
      "Gärtnerei Meier",
      "catalog seed of a nursery",
      "https://example.org/aloe",
    ]) {
      expect(isOperatorSourceNote(entered)).toBe(false);
    }
  });
});
