// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { GrowthLink } from "./history-link";

afterEach(cleanup);

describe("US-QS-32 the growth line as the opener of the page 'Verlauf'", () => {
  it("US-QS-32 has two text lines of room inside its 44 px from the start, so a reading that arrives moves nothing", () => {
    render(
      <MemoryRouter initialEntries={["/collection/plant/p1?tab=ueberblick"]}>
        <GrowthLink>
          <p>Wachstum</p>
        </GrowthLink>
      </MemoryRouter>,
    );
    const link = screen.getByRole("link");
    const room = link.firstElementChild as HTMLElement;
    // 40 px in a 44 px link: the link is as high with one line as with two.
    expect(link.className.split(" ")).toContain("min-h-11");
    expect(room.className.split(" ")).toEqual(expect.arrayContaining(["grid", "min-h-10"]));
    expect(room.textContent).toBe("Wachstum");
  });
});
