import { describe, expect, it } from "vitest";
import { GROWTH } from "./text";

describe("FR-BES-22 the growth measures of the catalog", () => {
  it("FR-BES-22 offers the leaf length in the proposal form next to the other growth measures", () => {
    expect(Object.entries(GROWTH)).toContainEqual(["leaf_length", "Blattlänge"]);
  });
});
