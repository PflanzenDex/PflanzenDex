// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { LayerOpenRow } from "./layer-part";
import { LayerPartGroup } from "./layer-part.group";

afterEach(cleanup);

// A list that scrolls (`ScrollEntries` with `fit`) clips what lies outside its rows: a ring with an offset reaches
// 4 px out and loses its top and its sides (issue 2650, DS-37). jsdom has no layout, so the class check stands for it.
describe("US-QS-15 · US-QS-17 the focus ring of a row that opens a layer stays inside the row (issue 2650, WCAG 2.4.7)", () => {
  it("US-QS-15 the ring is inset and has no offset, so a scrolling list does not clip it", () => {
    render(
      <MemoryRouter>
        <LayerOpenRow id="fn-light" title="Licht" value="offen" />
      </MemoryRouter>,
    );
    const cls = screen.getByRole("button", { name: /Licht/ }).className.split(" ");
    expect(cls).toEqual(
      expect.arrayContaining([
        "focus-visible:ring-2",
        "focus-visible:ring-inset",
        "focus-visible:ring-offset-0",
      ]),
    );
    expect(cls).not.toContain("focus-visible:ring-offset-2");
  });

  it("US-QS-15 SG-SHAPE-02 the row has the row radius and not the pill of the button base (issue 2653)", () => {
    render(
      <MemoryRouter>
        <LayerOpenRow id="fn-light" title="Licht" value="offen" />
      </MemoryRouter>,
    );
    const cls = screen.getByRole("button", { name: /Licht/ }).className.split(" ");
    expect(cls).toContain("rounded-xl");
    expect(cls).not.toContain("rounded-pill");
  });
});

describe("US-QS-32 · SG-SHAPE-03 rows that open layers stand in one inset group", () => {
  it("US-QS-32 · SG-SHAPE-08 a row of a group has no border of its own, 16 px at its sides and a hairline above the next one", () => {
    render(
      <MemoryRouter>
        <LayerPartGroup>
          <LayerOpenRow id="fn-light" title="Licht" value="offen" />
          <LayerOpenRow id="fn-water" title="Wasser" value="offen" />
        </LayerPartGroup>
      </MemoryRouter>,
    );
    const rows = screen.getAllByRole("button");
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      const cls = row.className.split(" ");
      expect(cls).toEqual(expect.arrayContaining(["px-4", "rounded-none", "before:inset-x-4"]));
      expect(cls).not.toContain("border-border");
      expect(cls).not.toContain("rounded-xl");
    }
    expect(rows[0]?.parentElement?.className).toContain("bg-card");
    expect(rows[1]?.parentElement).toBe(rows[0]?.parentElement);
  });
});

describe("US-QS-32 · SG-SHAPE-03 rows that a scrolling list draws as one group", () => {
  it("US-QS-32 · SG-SHAPE-08 a bare group draws no box of its own and its rows are flat", () => {
    const { container } = render(
      <MemoryRouter>
        <LayerPartGroup bare>
          <LayerOpenRow id="fn-light" title="Licht" value="offen" />
        </LayerPartGroup>
      </MemoryRouter>,
    );
    const row = screen.getByRole("button");
    expect(row.parentElement).toBe(container);
    expect(row.className.split(" ")).toContain("rounded-none");
    expect(row.className).not.toContain("border-border");
  });
});

describe("US-QS-32 · SG-LIST-04 a row that opens a layer may say what it is for", () => {
  it("US-QS-32 name, body and value read in this order; the body wraps and is never cut", () => {
    render(
      <MemoryRouter>
        <LayerOpenRow id="fn-light" title="Licht" body="Lege Zonen an." value="offen" />
      </MemoryRouter>,
    );
    const row = screen.getByRole("button");
    expect(row.textContent).toBe("Licht Lege Zonen an. offen");
    const body = screen.getByText("Lege Zonen an.");
    expect(body.className).not.toMatch(/truncate|line-clamp|whitespace-nowrap|text-muted/);
  });
});
