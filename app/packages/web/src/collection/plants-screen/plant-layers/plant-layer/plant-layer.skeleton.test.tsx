// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PlantLayerSkeleton } from "./plant-layer.skeleton";

afterEach(cleanup);

const classes = (el: Element) => el.getAttribute("class")?.split(" ") ?? [];

describe("US-QS-14 · US-QS-32 · SG-SHEET-08 the skeleton of the page of a plant mirrors its order, so nothing jumps when the plant arrives", () => {
  it("US-QS-14 the quick actions stand first, then 24 px, the tabs, and the chips and the photo row of the overview", async () => {
    render(<PlantLayerSkeleton label="Pflanze wird geladen …" />);
    const status = await screen.findByRole("status");
    const blocks = [...status.querySelectorAll(":scope > div:not(.sr-only)")];
    expect(blocks).toHaveLength(4);
    const [row, tabs, chips, photo] = blocks as [Element, Element, Element, Element];
    // Three equal buttons with 44 px height, and 12 px of the page plus 12 px below them.
    expect(row.children).toHaveLength(3);
    expect(classes(row)).toContain("mb-3");
    for (const button of row.children) expect(classes(button)).toContain("h-11");
    // The strip of the tabs: 44 px buttons in 4 px padding.
    expect(classes(tabs)).toContain("h-13");
    expect(chips.children.length).toBeGreaterThan(0);
    expect(photo.children.length).toBeGreaterThan(0);
  });
});
