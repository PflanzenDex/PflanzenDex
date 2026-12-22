// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ControlRow } from "./control-row";

afterEach(cleanup);

describe("US-QS-15 · SG-SHAPE-07 a row of buttons or chips", () => {
  it("US-QS-15 · wraps and keeps 8 px between its controls and between its lines", () => {
    render(
      <ControlRow>
        <button type="button">Gießen</button>
        <button type="button">Umtopfen</button>
      </ControlRow>,
    );
    const row = screen.getByRole("button", { name: "Gießen" }).parentElement as HTMLElement;
    expect(row.className).toBe("flex min-w-0 flex-wrap items-center gap-2");
    expect(row.children).toHaveLength(2);
  });

  it("US-QS-15 · takes no class that could set a distance", () => {
    const passed = (
      // @ts-expect-error the part takes no className
      <ControlRow className="gap-9">
        <button type="button">Messen</button>
      </ControlRow>
    );
    render(passed);
    const row = screen.getByRole("button", { name: "Messen" }).parentElement as HTMLElement;
    expect(row.className).not.toContain("gap-9");
  });

  const rowOf = (props: Omit<ComponentProps<typeof ControlRow>, "children">) => {
    render(
      <ControlRow {...props}>
        <li>Gießen</li>
      </ControlRow>,
    );
    return screen.getByText("Gießen").parentElement as HTMLElement;
  };

  it.each(["span", "ul", "ol"] as const)("US-QS-15 · renders as %s when asked", (as) => {
    expect(rowOf({ as }).tagName).toBe(as.toUpperCase());
  });

  it("US-QS-15 · as a list takes no browser margin or marker and has its name", () => {
    const row = rowOf({ as: "ul", label: "Räume" });
    expect(screen.getByRole("list", { name: "Räume" })).toBe(row);
    expect(row.className).toContain("m-0 list-none p-0");
  });

  it("US-QS-15 · with `nowrap` stays on one line", () => {
    expect(rowOf({ nowrap: true }).className).toBe("flex min-w-0 items-center gap-2");
  });

  it("US-QS-15 · with `stack` puts the buttons under each other on a phone and in a row from `sm`", () => {
    expect(rowOf({ stack: true }).className).toBe(
      "flex min-w-0 flex-col items-stretch sm:flex-row sm:flex-wrap sm:items-center gap-2",
    );
  });

  it.each([
    ["split", "justify-between"],
    ["center", "justify-center"],
    ["end", "justify-end"],
  ] as const)("US-QS-15 · justify %s", (justify, expected) => {
    expect(rowOf({ justify }).className).toContain(expected);
  });

  it.each([
    ["top", "items-start"],
    ["baseline", "items-baseline"],
    ["bottom", "items-end"],
  ] as const)("US-QS-15 · align %s", (align, expected) => {
    const classes = rowOf({ align }).className;
    expect(classes).toContain(expected);
    expect(classes).not.toContain("items-center");
  });
});
