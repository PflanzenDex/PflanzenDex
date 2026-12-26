// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { NearName, differingParts } from "./name-diff";

afterEach(cleanup);

describe("US-BES-10 the difference of a near spelling is shown", () => {
  it("US-BES-10 the part of the other name that the proposal does not have is marked", () => {
    expect(differingParts("Echeveria elegans", "Echeveria elegance")).toEqual([
      { text: "Echeveria elegan", differs: false },
      { text: "ce", differs: true },
    ]);
  });

  it("US-BES-10 a changed letter in the middle is one marked letter between two unmarked parts", () => {
    expect(differingParts("Ficus elastica", "Ficus elastika")).toEqual([
      { text: "Ficus elasti", differs: false },
      { text: "k", differs: true },
      { text: "a", differs: false },
    ]);
  });

  it("US-BES-10 the case of a letter is no difference: the comparison reads the names as the catalog does", () => {
    expect(differingParts("ficus elastica", "Ficus elastica")).toEqual([
      { text: "Ficus elastica", differs: false },
    ]);
  });

  it("US-BES-10 the name stands with its difference in words, so colour and weight are not the only sign", () => {
    render(<NearName own="Ficus elastica" other="Ficus elastika" distance={1} />);
    expect(screen.getByText("Ficus elasti", { exact: false }).textContent).toContain(
      "Ficus elastika",
    );
    expect(screen.getByText("1 Zeichen anders")).toBeTruthy();
    expect(screen.getByText("k").tagName).toBe("STRONG");
  });

  it("US-BES-10 a distance of two says 2 Zeichen anders", () => {
    render(<NearName own="Ficus elastica" other="Ficus elastikaa" distance={2} />);
    expect(screen.getByText("2 Zeichen anders")).toBeTruthy();
  });
});
