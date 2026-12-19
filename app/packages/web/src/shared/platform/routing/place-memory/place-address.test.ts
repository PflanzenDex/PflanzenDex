import { describe, expect, it } from "vitest";
import { placeSearch } from "./place-address";

describe("US-QS-32 · SG-SYS-02 the search a stored place keeps", () => {
  it.each([
    ["without a search, nothing is removed", "", ""],
    ["with the search text only, no search part is stored", "?q=rosa", ""],
    [
      "with the search text among other parts, the other parts stay in order",
      "?view=species&q=rosa&filter=caught",
      "?view=species&filter=caught",
    ],
    [
      "with an encoded search text, the whole text is dropped",
      "?q=Ficus%20elastica&view=catalog",
      "?view=catalog",
    ],
    [
      "with an open sheet and the search text, both are dropped and the view stays",
      "?q=rosa&sheet=care&view=catalog",
      "?view=catalog",
    ],
    [
      "with a filter that is not free text, the filter and the sorting stay",
      "?filter=caught&sort=family",
      "?filter=caught&sort=family",
    ],
  ])("US-QS-32 %s", (_name, search, kept) => {
    expect(placeSearch(search)).toBe(kept);
  });
});
