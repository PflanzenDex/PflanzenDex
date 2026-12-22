// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PageSections } from "./page-sections";

afterEach(cleanup);

describe("US-QS-15 · SG-SHAPE-07 the sections of a page", () => {
  it("US-QS-15 · stand in one column of the reading width, 24 px apart, with no margin of their own", () => {
    render(
      <PageSections>
        <p>Erster Abschnitt</p>
        <p>Zweiter Abschnitt</p>
      </PageSections>,
    );
    const column = screen.getByText("Erster Abschnitt").parentElement as HTMLElement;
    expect(column.className).toBe("flex min-w-0 max-w-xl flex-col gap-6");
    expect(column.children).toHaveLength(2);
  });

  it("US-QS-15 · takes no class that could set a distance", () => {
    const passed = (
      // @ts-expect-error the part takes no className
      <PageSections className="gap-9">
        <p>Inhalt</p>
      </PageSections>
    );
    render(passed);
    expect(screen.getByText("Inhalt").parentElement?.className).not.toContain("gap-9");
  });
});
