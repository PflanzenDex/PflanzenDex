// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MetaLine } from "./meta-line";

afterEach(cleanup);

const lineOf = (props: Omit<ComponentProps<typeof MetaLine>, "children">) => {
  render(
    <MetaLine {...props}>
      <li>Zone 2</li>
      <li>vor 3 Tagen</li>
    </MetaLine>,
  );
  return screen.getByText("Zone 2").parentElement as HTMLElement;
};

describe("US-QS-15 · SG-SHAPE-07 values side by side that wrap", () => {
  it("US-QS-15 · keep 8 px between them and 4 px between their lines", () => {
    expect(lineOf({}).className).toBe("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1");
  });

  it.each(["span", "ul", "ol"] as const)("US-QS-15 · renders as %s when asked", (as) => {
    expect(lineOf({ as }).tagName).toBe(as.toUpperCase());
  });

  it("US-QS-15 · as a list takes no browser margin or marker and has its name", () => {
    const line = lineOf({ as: "ul", label: "Angaben" });
    expect(screen.getByRole("list", { name: "Angaben" })).toBe(line);
    expect(line.className).toContain("m-0 list-none p-0");
  });

  it.each([
    ["split", "justify-between"],
    ["center", "justify-center"],
    ["end", "justify-end"],
  ] as const)("US-QS-15 · justify %s", (justify, expected) => {
    expect(lineOf({ justify }).className).toContain(expected);
  });

  it.each([
    ["top", "items-start"],
    ["baseline", "items-baseline"],
    ["bottom", "items-end"],
  ] as const)("US-QS-15 · align %s", (align, expected) => {
    const classes = lineOf({ align }).className;
    expect(classes).toContain(expected);
    expect(classes).not.toContain("items-center");
  });

  it("US-QS-15 · takes no class that could set a distance", () => {
    const passed = (
      // @ts-expect-error the part takes no className
      <MetaLine className="gap-9">
        <span>Art</span>
      </MetaLine>
    );
    render(passed);
    expect(screen.getByText("Art").parentElement?.className).not.toContain("gap-9");
  });
});
