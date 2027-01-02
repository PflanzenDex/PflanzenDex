// @vitest-environment jsdom
import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import preview from "../../../../../.storybook/preview";
import { LOADING_LINE_MS } from "@/shared/patterns/states/skeleton-line/skeleton-line";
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
    expect(group.querySelector(".rounded-full")?.className).toContain("size-[20px]");
  });

  it("US-QS-15 · a plain row has the title line only, and a dense row the 8 px of a dense GroupedRow", () => {
    const { container } = render(<GroupedRowSkeleton plain dense />);
    expect(container.querySelectorAll("[data-skeleton-line]")).toHaveLength(1);
    expect(container.querySelector("li > div")?.className).toContain("py-2");
  });

  it("US-QS-32 SG-STATE-02 · rows of text without a chevron say in their first line that the wait is long", () => {
    vi.useFakeTimers();
    const { container } = render(<GroupedRowSkeleton rows={3} lines={1} loadingLine />);
    act(() => {
      vi.advanceTimersByTime(LOADING_LINE_MS);
    });
    expect(container.querySelectorAll("[data-loading-line]")).toHaveLength(1);
    expect(container.querySelector("li [data-loading-line]")?.textContent).toBe("Lädt …");
    expect(container.querySelector(".rounded-full")).toBeNull();
    vi.useRealTimers();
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

describe("US-POK-06 · SG-STATE-02 · issue 3272 a row whose second line may not come", () => {
  it("US-POK-06 · issue 3272 the first row keeps the room of two lines and draws one", () => {
    const { container } = render(<GroupedRowSkeleton rows={2} dense plain roomForMeta />);
    const [first, second] = [...container.querySelectorAll("li")] as HTMLElement[];
    expect(first?.querySelector(".min-h-12")).not.toBeNull();
    expect(first?.querySelectorAll("[data-skeleton-line]")).toHaveLength(1);
    expect(second?.querySelector(".min-h-12")).toBeNull();
  });
});
