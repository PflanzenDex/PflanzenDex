// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { ExchangeRouteSkeleton } from "./exchange.skeleton";

afterEach(cleanup);

const classesOf = (element: Element) => (element.getAttribute("class") ?? "").split(" ");

describe("ExchangeRouteSkeleton (US-QS-15, DS-52)", () => {
  it("US-QS-15 issue 3147 · the add button's placeholder is a 44 px box with a 36 px fill in the top bar, not a wide block (DS-52)", async () => {
    const { container } = render(
      <MemoryRouter>
        <ExchangeRouteSkeleton />
      </MemoryRouter>,
    );
    const header = container.querySelector("[data-page-header]") as HTMLElement;
    // The one action of the header, the last entry of the row.
    const box = header.lastElementChild?.firstElementChild as HTMLElement;
    // 44 x 44 px as the loaded "+" (Button size="icon"); 4 px above and below in the bar leave the 36 px fill (SG-BTN-07).
    expect(classesOf(box)).toEqual(
      expect.arrayContaining(["size-11", "shrink-0", "page-bar:py-1"]),
    );
    expect(classesOf(box).filter((name) => /^(?:page-bar:)?[hw]-/.test(name))).toEqual([]);
    const fill = await waitFor(() => {
      const block = box.querySelector(".animate-pulse");
      expect(block).not.toBeNull();
      return block as Element;
    });
    expect(classesOf(fill)).toEqual(expect.arrayContaining(["h-full", "w-full"]));
  });
});
