// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PaneRegion } from "./pane-region";

afterEach(cleanup);

describe("US-QS-32 · DS-61 · QG-U8 PaneRegion: a box that scrolls inside itself, marked for the frame", () => {
  it("US-QS-32 it is a marked scroll region that keeps its scroll to itself and takes the caller's classes", () => {
    render(
      <PaneRegion className="max-h-40" role="group" aria-label="Liste">
        <p>Inhalt</p>
      </PaneRegion>,
    );
    const region = screen.getByRole("group", { name: "Liste" });
    expect(region.hasAttribute("data-scroll-region")).toBe(true);
    expect(region.className.split(" ")).toEqual(
      expect.arrayContaining(["overflow-y-auto", "overscroll-contain", "max-h-40"]),
    );
    expect(region.textContent).toBe("Inhalt");
  });
});
