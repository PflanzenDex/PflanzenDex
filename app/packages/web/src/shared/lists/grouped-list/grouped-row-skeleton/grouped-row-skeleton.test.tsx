// @vitest-environment jsdom
import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import preview from "../../../../../.storybook/preview";
import { GROUP } from "../group-classes";
import { unmountStoryRuns } from "@/shared/testing/story-teardown/story-teardown";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { GroupedRowSkeleton } from "./grouped-row-skeleton";
import * as stories from "./grouped-row-skeleton.stories";

setProjectAnnotations([preview]);
const catalog = composeStories(stories);

beforeAll(() => setViewportWidth(360));

afterEach(async () => {
  await unmountStoryRuns();
  cleanup();
});

describe("US-QS-15 · SG-STATE-02 the loading row of a group", () => {
  it("US-QS-15 · is one group with one row of two lines and the box of the chevron, hidden from assistive technology", () => {
    const { container } = render(<GroupedRowSkeleton />);
    const group = container.querySelector("ul") as HTMLElement;
    expect(group.getAttribute("aria-hidden")).toBe("true");
    expect(group.className).toBe(GROUP);
    expect(group.querySelectorAll("li")).toHaveLength(1);
    expect(group.querySelectorAll("[data-skeleton-line]")).toHaveLength(2);
    expect(group.querySelector(".rounded-full")?.className).toContain("size-[16px]");
  });

  it("US-QS-15 · a plain row has the title line only, and a dense row the 8 px of a dense GroupedRow", () => {
    const { container } = render(<GroupedRowSkeleton plain dense />);
    expect(container.querySelectorAll("[data-skeleton-line]")).toHaveLength(1);
    expect(container.querySelector("li > div")?.className).toContain("py-2");
  });

  it("US-QS-15 SG-SHAPE-03 · more rows stand in the one group, parted by hairlines", () => {
    const { container } = render(<GroupedRowSkeleton rows={5} />);
    expect(container.querySelectorAll("ul")).toHaveLength(1);
    const rows = container.querySelectorAll("li");
    expect(rows).toHaveLength(5);
    for (const row of rows) expect(row.className).toContain("before:bg-border");
  });

  it("US-QS-15 SG-SHAPE-03 · a row with a sentence has a third line between the title and the meta line", () => {
    const { container } = render(<GroupedRowSkeleton rows={2} body />);
    expect(container.querySelectorAll("li [data-skeleton-line]")).toHaveLength(6);
  });

  for (const [name, Story] of Object.entries(catalog))
    it(`US-QS-15 · story ${name} renders and its play passes`, async () => {
      await Story.run();
    });
});
