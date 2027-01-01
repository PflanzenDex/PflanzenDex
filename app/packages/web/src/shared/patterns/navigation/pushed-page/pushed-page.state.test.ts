import { describe, expect, it } from "vitest";
import { BESIDE_LIST, isBesideList, keptFocus } from "./pushed-page.state";

describe("US-QS-14 · the mark of a page beside its list (SG-NAV-05)", () => {
  it("US-QS-14 only the mark says that a page is beside its list: keepFocus alone does not", () => {
    expect(isBesideList({ keepFocus: true })).toBe(false);
    expect(isBesideList({ [BESIDE_LIST]: true, keepFocus: true })).toBe(true);
    expect(isBesideList(null)).toBe(false);
  });

  it("US-QS-14 a writer on a page beside its list keeps the mark with the focus", () => {
    expect(keptFocus({ pagePushed: true, [BESIDE_LIST]: true })).toEqual({
      keepFocus: true,
      [BESIDE_LIST]: true,
    });
  });

  it("US-QS-14 a writer on any other page keeps the focus alone, without the mark", () => {
    expect(keptFocus({ keepFocus: true })).toEqual({ keepFocus: true });
    expect(keptFocus(null)).toEqual({ keepFocus: true });
  });
});
