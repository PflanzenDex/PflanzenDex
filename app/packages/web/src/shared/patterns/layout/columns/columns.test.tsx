// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Columns } from "./columns";

afterEach(cleanup);

const gridOf = (props: Omit<ComponentProps<typeof Columns>, "children">) => {
  render(
    <Columns {...props}>
      <li>Karte</li>
    </Columns>,
  );
  return screen.getByText("Karte").parentElement as HTMLElement;
};

describe("US-QS-15 · SG-SHAPE-07 parts in columns", () => {
  it.each([
    ["fields", "grid min-w-0 grid-cols-1 items-start gap-3 @md:grid-cols-2"],
    ["cards", "grid min-w-0 grid-cols-1 gap-3 @lg:grid-cols-2 @3xl:grid-cols-3"],
    ["wideCards", "grid min-w-0 grid-cols-1 gap-3 @2xl:grid-cols-2"],
    ["pair", "grid min-w-0 grid-cols-2 items-start gap-3"],
    ["tiles", "grid min-w-0 grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-3"],
    [
      "terms",
      "grid min-w-0 grid-cols-1 gap-x-3 gap-y-1 [overflow-wrap:anywhere] @min-[12rem]:grid-cols-[auto_minmax(0,1fr)]",
    ],
    ["cells", "grid min-w-0 grid-cols-6 gap-2 @md:grid-cols-12"],
    [
      "facts",
      "grid min-w-0 grid-cols-1 items-baseline gap-3 @min-[24rem]:grid-cols-[auto_minmax(0,1fr)] @min-[24rem]:[&>*]:contents",
    ],
  ] as const)("US-QS-15 · kind %s", (kind, classes) => {
    expect(gridOf({ kind }).className).toBe(classes);
  });

  it("US-QS-15 · the columns follow the width of their box, not of the window: a container surrounds the grid", () => {
    const box = gridOf({ kind: "fields" }).parentElement as HTMLElement;
    expect(box.className).toBe("@container w-full min-w-0");
  });

  it.each(["ul", "ol"] as const)("US-QS-15 · as %s takes no browser margin or marker", (as) => {
    const grid = gridOf({ kind: "cards", as, label: "Karten" });
    expect(grid.tagName).toBe(as.toUpperCase());
    expect(screen.getByRole("list", { name: "Karten" })).toBe(grid);
    expect(grid.className).toContain("m-0 list-none p-0");
  });

  it("US-QS-15 · as a dl holds terms and their values", () => {
    const { container } = render(
      <Columns kind="terms" as="dl">
        <dt>Art</dt>
        <dd>Monstera</dd>
      </Columns>,
    );
    expect(container.querySelector("dl")?.className).toContain("grid");
  });

  it("US-QS-15 · takes no class that could set a distance", () => {
    const passed = (
      // @ts-expect-error the part takes no className
      <Columns kind="pair" className="gap-9">
        <span>Von</span>
      </Columns>
    );
    render(passed);
    expect(screen.getByText("Von").parentElement?.className).not.toContain("gap-9");
  });
});
