import { describe, expect, it } from "vitest";
import { PAGE_MARGIN } from "./page-margin";

describe("US-QS-15 · SG-SHAPE-07 the margin of a page (issue 3121)", () => {
  it("US-QS-15 · the box around the content and the content itself stand the same distance from the edges", () => {
    const sizes = (classes: string) =>
      classes.split(" ").map((c) => c.replace(/[pm](?=[xt]-)/, ""));
    expect(sizes(PAGE_MARGIN.around)).toEqual(sizes(PAGE_MARGIN.inside));
  });
});
