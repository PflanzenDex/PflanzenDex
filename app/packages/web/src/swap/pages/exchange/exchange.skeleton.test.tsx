// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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

  it("US-QS-15 #3167 the privacy line is there at every width in the page's text size, so the list under it does not move", () => {
    render(
      <MemoryRouter>
        <ExchangeRouteSkeleton />
      </MemoryRouter>,
    );
    const line = screen.getByText("Nur deine Freunde sehen deine Angebote.");
    // The loaded page says it as `text-sm`, on a phone too.
    expect(classesOf(line)).toContain("text-sm");
    expect(classesOf(line).filter((name) => /(^|:)(hidden|block)$/.test(name))).toEqual([]);
  });

  it("US-QS-15 #3167 the blocks stand where the loaded page shows its switch of the parts and its first rows", async () => {
    const { container } = render(
      <MemoryRouter>
        <ExchangeRouteSkeleton />
      </MemoryRouter>,
    );
    const list = await waitFor(() => {
      const found = container.querySelector("ul[aria-hidden='true']");
      expect(found).not.toBeNull();
      return found as Element;
    });
    // Rows with the thumbnail box of an ObjectRow, as the loaded list draws them; no form fields, the page shows none.
    expect(list.querySelectorAll("li").length).toBeGreaterThan(0);
    expect(list.querySelector("li .rounded-lg")).not.toBeNull();
    // Above the rows one block as high as the track of the switch (52 px).
    const track = list.previousElementSibling as HTMLElement;
    expect(classesOf(track)).toContain("h-13");
  });
});
