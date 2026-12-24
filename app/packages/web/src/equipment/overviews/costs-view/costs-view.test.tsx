// @vitest-environment jsdom
import { cleanup, render as plainRender, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { EquipmentRow } from "@pflanzendex/core";
import { plain } from "@/shared/testing/plain-text";
import { CostsView } from "./costs-view";

let n = 0;
const item = (type: string, priceEur: number | null) =>
  ({ id: `e${++n}`, type, name: `Teil ${n}`, priceEur }) as unknown as EquipmentRow;

afterEach(cleanup);

const render = (ui: ReactElement) => plainRender(<MemoryRouter>{ui}</MemoryRouter>);

/** The row that opens the records without a price, when there is one. */
const unpricedRow = () => screen.queryByRole("link", { name: /ohne Preis$/ });

describe("US-EQU-09 cost view", () => {
  it("US-EQU-09 shows the sum per type and in total", () => {
    render(<CostsView items={[item("Lamp", 49.9), item("Lamp", null), item("Timer", 12.5)]} />);
    const section = screen.getByRole("region", { name: "Kosten" });
    expect(section.textContent).toContain("62,40 €");
    expect(section.textContent).toContain("Summe über 2 von 3 Geräten");
    const lamp = within(screen.getByRole("grid", { name: "Kosten je Art" })).getAllByRole(
      "row",
    )[0] as HTMLElement;
    expect(lamp.textContent).toContain("49,90 €");
  });

  it("US-EQU-09 · US-QS-32 one record without a price is one row: '1 Gerät ohne Preis' with a chevron", () => {
    render(<CostsView items={[item("Lamp", 10), item("Pump", null)]} />);
    const row = unpricedRow() as HTMLElement;
    expect(plain(row.textContent)).toBe("1 Gerät ohne Preis");
    // It opens a page, not a layer (issue 3104, SG-NAV-04).
    expect(row.getAttribute("href")).toBe("/collection/devices?tab=unpriced");
    expect(row.getAttribute("aria-haspopup")).toBeNull();
    expect(row.querySelector("svg")).not.toBeNull();
  });

  it("US-EQU-09 · US-QS-32 two records without a price agree in number: '2 Geräte ohne Preis'", () => {
    render(<CostsView items={[item("Lamp", 10), item("Pump", null), item("Pot", null)]} />);
    expect(plain(unpricedRow()?.textContent)).toBe("2 Geräte ohne Preis");
    expect(screen.queryByText(/ist der Preis unbekannt/)).toBeNull();
  });

  it("US-EQU-09 · US-QS-15 SG-SHAPE-03 the types are one inset grouped list, not loose lines", () => {
    render(<CostsView items={[item("Lamp", 49.9), item("Timer", 12.5)]} />);
    const grid = screen.getByRole("grid", { name: "Kosten je Art" });
    expect(grid.className).toContain("[&>li]:bg-card");
    expect(grid.innerHTML).not.toContain("border-b");
  });

  it("US-EQU-09 no row when every price is known", () => {
    render(<CostsView items={[item("Lamp", 10), item("Pump", 0)]} />);
    expect(unpricedRow()).toBeNull();
    expect(screen.getByRole("region", { name: "Kosten" }).textContent).not.toContain("ohne Preis");
  });

  it("US-EQU-09 only the type with a gap says '1 von 3 ohne Preis'; a complete type has no meta line", () => {
    render(
      <CostsView
        items={[item("Lamp", 10), item("Lamp", 12), item("Lamp", null), item("Timer", 12.5)]}
      />,
    );
    const [lamp, timer] = within(screen.getByRole("grid", { name: "Kosten je Art" })).getAllByRole(
      "row",
    ) as [HTMLElement, HTMLElement];
    expect(plain(lamp.textContent)).toContain("1 von 3 ohne Preis");
    expect(plain(timer.textContent)).toBe("Zeitschaltuhr 12,50 €");
    expect(screen.queryByText(/Preis bekannt bei/)).toBeNull();
  });

  it("US-EQU-09 · US-QS-15 · issue 1182 the types page by the free height of the layer", () => {
    render(<CostsView items={[item("Lamp", 49.9), item("Timer", 12.5)]} />);
    expect(screen.getByRole("grid", { name: "Kosten je Art" }).hasAttribute("data-page-fit")).toBe(
      false,
    );
  });

  it("US-EQU-09 reads unknown instead of 0 when no price is known and names what is not estimated", () => {
    render(<CostsView items={[item("Pot", null)]} />);
    const section = screen.getByRole("region", { name: "Kosten" });
    expect(section.textContent).toContain("unbekannt");
    expect(section.textContent).not.toContain("0,00");
    expect(section.textContent).toContain("Ohne Strom- und Ersatzkosten.");
  });

  it("US-EQU-09 shows nothing without equipment", () => {
    render(<CostsView items={[]} />);
    expect(screen.queryByRole("region", { name: "Kosten" })).toBeNull();
  });
});
