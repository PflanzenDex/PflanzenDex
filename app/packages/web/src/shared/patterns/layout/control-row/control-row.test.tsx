// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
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
});
