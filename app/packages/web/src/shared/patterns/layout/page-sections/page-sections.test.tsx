// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PageSections } from "./page-sections";

afterEach(cleanup);

describe("US-QS-15 · SG-SHAPE-07 the sections of a page", () => {
  it("US-QS-15 · stand in one column as wide as the page, 24 px apart, with no width and no margin of their own (issue 3171)", () => {
    render(
      <PageSections>
        <p>Erster Abschnitt</p>
        <p>Zweiter Abschnitt</p>
      </PageSections>,
    );
    const column = screen.getByText("Erster Abschnitt").parentElement as HTMLElement;
    expect(column.className).toBe("flex min-w-0 flex-col gap-6");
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

  it("US-QS-15 · with `fill` takes the rest of a flex column", () => {
    render(
      <PageSections fill>
        <p>Liste</p>
      </PageSections>,
    );
    expect(screen.getByText("Liste").parentElement?.className).toBe(
      "flex min-w-0 flex-col gap-6 min-h-0 flex-1",
    );
  });

  it("US-QS-15 · with `lead` ends one section distance before the content that follows it (issue 3188)", () => {
    render(
      <PageSections lead>
        <p>Hinweis</p>
      </PageSections>,
    );
    expect(screen.getByText("Hinweis").parentElement?.className).toBe(
      "flex min-w-0 flex-col gap-6 pb-6",
    );
  });

  it("US-QS-15 · with `side` sets panes side by side, 24 px apart, as tall as each other and as wide as the page", () => {
    render(
      <PageSections side>
        <div>Liste</div>
        <div>Einzelheiten</div>
      </PageSections>,
    );
    const row = screen.getByText("Liste").parentElement as HTMLElement;
    expect(row.className).toBe("flex min-w-0 gap-6");
    expect(row.children).toHaveLength(2);
  });
});
