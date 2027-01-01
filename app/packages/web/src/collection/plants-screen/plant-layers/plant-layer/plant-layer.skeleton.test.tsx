// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PlantLayerSkeleton, PlantSlotSkeleton } from "./plant-layer.skeleton";

afterEach(cleanup);

const classes = (el: Element) => el.getAttribute("class")?.split(" ") ?? [];

describe("US-QS-14 · US-QS-32 · SG-SHEET-08 the skeleton of the page of a plant mirrors its order, so nothing jumps when the plant arrives", () => {
  it("US-QS-14 the quick actions stand first, then 24 px, the tabs, and the chips and the photo row of the overview", async () => {
    render(<PlantLayerSkeleton label="Pflanze wird geladen …" />);
    const status = await screen.findByRole("status");
    const page = status.querySelector(":scope > div:not(.sr-only)") as Element;
    // The quick actions and what stands under them are sections of the page, 24 px apart.
    expect(classes(page)).toContain("gap-6");
    expect(page.children).toHaveLength(2);
    const [row, below] = [...page.children] as [Element, Element];
    expect(below.children).toHaveLength(3);
    const [tabs, chips, photo] = [...below.children] as [Element, Element, Element];
    // Three equal buttons with 44 px height.
    expect(row.children).toHaveLength(3);
    for (const button of row.children) expect(classes(button)).toContain("h-11");
    // The strip of the tabs: 44 px buttons in 4 px padding.
    expect(classes(tabs)).toContain("h-13");
    expect(chips.children.length).toBeGreaterThan(0);
    expect(photo.children.length).toBeGreaterThan(0);
  });
});

describe("US-QS-14 issue 1697 · the history part while its code loads has the shape it has while its data loads (DS-52)", () => {
  it("US-QS-14 issue 1697 · is two entry rows of three lines each, so nothing moves when the code arrives", async () => {
    render(<PlantSlotSkeleton part="history" label="Wird geladen …" />);
    const status = await screen.findByRole("status");
    const rows = status.querySelectorAll("li");
    expect(rows).toHaveLength(2);
    for (const entry of rows)
      expect(entry.querySelectorAll("[data-skeleton-line]")).toHaveLength(3);
  });
});
