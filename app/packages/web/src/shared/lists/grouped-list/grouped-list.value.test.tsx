// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { ObjectRow } from "../object-row/object-row";
import { GroupedList, GroupedRow } from "./grouped-list";

afterEach(cleanup);

const wrap = (ui: React.ReactNode) => <MemoryRouter>{ui}</MemoryRouter>;
const classesOf = (el: Element) => el.className.split(" ");

describe("US-QS-32 GroupedRow value: one element that sits beside the name when the row is wide and under it when narrow (issue 2302)", () => {
  const row = (meta?: string) =>
    render(
      wrap(
        <GroupedList>
          <GroupedRow onClick={() => undefined} title="Geräte" value="3 Geräte" meta={meta} />
        </GroupedList>,
      ),
    );

  it("US-QS-32 the value is in the row once, so the row is named by it once (no duplicate text)", () => {
    row();
    expect(screen.getAllByText("3 Geräte")).toHaveLength(1);
    // The name reads in the order the row shows: the title, then the value (WCAG 2.5.3).
    expect(screen.getByRole("button", { name: "Geräte 3 Geräte" })).toBeTruthy();
  });

  it("US-QS-32 the value stands between the title and the meta line, in the order a keeper reads them", () => {
    row("Lampen");
    expect(screen.getByRole("button", { name: "Geräte 3 Geräte Lampen" })).toBeTruthy();
    expect(plain(screen.getByRole("button").textContent)).toBe("Geräte 3 Geräte Lampen");
  });

  it("US-QS-32 the row is its own size container: from 18 rem the value moves to the trailing edge, on the line of the name", () => {
    row();
    const button = screen.getByRole("button");
    expect(classesOf(button)).toContain("@container");
    const value = screen.getByText("3 Geräte");
    // Narrow: under the name, small and muted. Wide: in the second column of the name's line, at the trailing edge.
    expect(classesOf(value)).toEqual(
      expect.arrayContaining([
        "text-sm",
        "text-muted-foreground",
        "@min-[18rem]:col-start-2",
        "@min-[18rem]:row-start-1",
        "@min-[18rem]:text-right",
        "@min-[18rem]:text-base",
        "@min-[18rem]:text-foreground",
        "tabular-nums",
      ]),
    );
    const column = value.parentElement as HTMLElement;
    expect(classesOf(column)).toEqual(
      expect.arrayContaining([
        "@min-[18rem]:grid",
        "@min-[18rem]:grid-cols-[minmax(7rem,1fr)_auto]",
      ]),
    );
  });

  it("US-QS-32 a long value wraps in its own column: the name column keeps at least 7 rem, not one letter per line", () => {
    render(
      wrap(
        <GroupedList>
          <GroupedRow title="In PflanzenDéx" value="40 % (482 von 1.204 Sammlern mit Statistik)" />
        </GroupedList>,
      ),
    );
    const column = screen.getByText("In PflanzenDéx").parentElement as HTMLElement;
    expect(column.className).toContain("minmax(7rem,1fr)");
  });

  it("US-QS-32 the meta line spans both columns, so it stays under the name and the value", () => {
    row("Lampen");
    expect(classesOf(screen.getByText("Lampen"))).toContain("@min-[18rem]:col-span-2");
  });

  it("US-QS-32 the row keeps its chevron after the value: a value is no trailing element of its own", () => {
    row();
    const button = screen.getByRole("button");
    expect(button.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    const last = button.lastElementChild as HTMLElement;
    expect(last.tagName.toLowerCase()).toBe("svg");
  });

  it("US-QS-32 a row without a value is as before: no size container, no grid", () => {
    render(
      wrap(
        <GroupedList>
          <GroupedRow onClick={() => undefined} title="Geräte" meta="Lampen" />
        </GroupedList>,
      ),
    );
    const button = screen.getByRole("button");
    expect(classesOf(button)).not.toContain("@container");
    const column = screen.getByText("Geräte").parentElement as HTMLElement;
    expect(column.className).not.toContain("@min-[18rem]:grid");
  });
});

describe("US-QS-32 GroupedRow and ObjectRow label: the accessible name of a row that adds a word to what it shows (issue 2298)", () => {
  it("US-QS-32 a button row takes the label as its accessible name; the visible text stays what it was", () => {
    render(
      wrap(
        <GroupedList>
          <GroupedRow
            onClick={() => undefined}
            title="Bogenhanf"
            meta="Dracaena trifasciata"
            label="Vergleichswerte: Bogenhanf Dracaena trifasciata"
          />
        </GroupedList>,
      ),
    );
    const button = screen.getByRole("button", {
      name: "Vergleichswerte: Bogenhanf Dracaena trifasciata",
    });
    expect(button.getAttribute("aria-label")).toBe(
      "Vergleichswerte: Bogenhanf Dracaena trifasciata",
    );
    expect(plain(button.textContent)).toBe("Bogenhanf Dracaena trifasciata");
  });

  it("US-QS-32 a link row takes the label as its accessible name too", () => {
    render(
      wrap(
        <GroupedList>
          <GroupedRow to="/plant/p1" title="Efeutute" label="Pflanze Efeutute" />
        </GroupedList>,
      ),
    );
    expect(screen.getByRole("link", { name: "Pflanze Efeutute" }).getAttribute("aria-label")).toBe(
      "Pflanze Efeutute",
    );
  });

  it("US-QS-32 without a label the name comes from the content and no aria-label is written", () => {
    render(
      wrap(
        <GroupedList>
          <GroupedRow onClick={() => undefined} title="Efeutute" meta="Epipremnum" />
        </GroupedList>,
      ),
    );
    expect(screen.getByRole("button").getAttribute("aria-label")).toBeNull();
  });

  it("US-QS-32 an object row passes the label on to its link or button", () => {
    render(
      wrap(
        <ObjectRow
          onClick={() => undefined}
          title="Bogenhanf"
          meta="Dracaena trifasciata"
          label="Vergleichswerte: Bogenhanf Dracaena trifasciata"
        />,
      ),
    );
    expect(
      screen.getByRole("button", { name: "Vergleichswerte: Bogenhanf Dracaena trifasciata" }),
    ).toBeTruthy();
  });
});
