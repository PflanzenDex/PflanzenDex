// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SammlungShape } from "../../sammlung-view";
import { Waiting } from "./collection-area.waiting";

afterEach(cleanup);

const EQUIPMENT: SammlungShape = {
  view: "equipment",
  sort: "pokedex",
  group: "all",
  managing: false,
};
const LOCATIONS: SammlungShape = { ...EQUIPMENT, view: "plants", managing: true };

const renderAt = (address: string, shape: SammlungShape) =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <Waiting report={vi.fn()} shape={shape} />
    </MemoryRouter>,
  );

describe("US-QS-32 a page of a read topic while its code is on its way", () => {
  it.each([
    ["/collection/costs", "Kosten"],
    ["/collection/needs", "Bedarf"],
    ["/collection/lamps", "Lampen und Zonen"],
    ["/collection/sensors", "Sensoren"],
    ["/collection/equipment-wishes", "Geräte-Wünsche"],
    ["/collection/substrate", "Substrat"],
  ])("US-QS-32 %s has its title as the one h1 and the way back at once", async (address, title) => {
    renderAt(address, EQUIPMENT);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
    expect(screen.getAllByRole("heading")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
    expect((await screen.findByRole("status")).textContent).toContain("Geräte werden geladen");
  });

  it("US-QS-32 · US-QS-18 the light reference names its parent, the locations", async () => {
    renderAt("/collection/light-reference", LOCATIONS);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Lichtbedarf und Einstufung",
    );
    expect(screen.getByRole("button", { name: "Zurück zu Standorte und Lichtzonen" })).toBeTruthy();
    expect((await screen.findByRole("status")).textContent).toContain("Standorte und Lichtzonen");
  });

  it("US-QS-32 the management of locations keeps its title and way back while its code is on its way (issue 2252)", async () => {
    renderAt("/collection?view=plants&manage=locations", LOCATIONS);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Standorte und Lichtzonen");
    expect(screen.getByRole("link", { name: "Zurück zur Sammlung" })).toBeTruthy();
    expect((await screen.findByRole("status")).textContent).toContain("Standorte und Lichtzonen");
  });

  it("US-QS-32 the list of a mode keeps the title area of the Sammlung, so its fallback has no heading", async () => {
    renderAt("/collection?view=equipment", EQUIPMENT);
    expect((await screen.findByRole("status")).textContent).toContain("Geräte werden geladen");
    expect(screen.queryByRole("heading")).toBeNull();
  });
});

describe("US-QS-14 issue 1697 · a page of its own while its code is on its way", () => {
  it.each([
    ["/collection/devices", "Geräte", "Zurück zur Sammlung", "Geräte werden geladen"],
    ["/collection/device/d1", "Gerät", "Zurück zu Geräte", "Gerät wird geladen"],
    ["/collection/archive", "Archiv", "Zurück zur Sammlung", "Archiv wird geladen"],
  ])(
    "US-QS-14 issue 1697 · %s has its own title, way back and one status",
    async (address, title, back, loading) => {
      renderAt(address, EQUIPMENT);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
      expect(screen.getByRole("button", { name: back })).toBeTruthy();
      expect((await screen.findByRole("status")).textContent).toContain(loading);
      expect(screen.getAllByRole("status")).toHaveLength(1);
    },
  );
});

describe("US-QS-14 issue 1697 · the page of a plant while its code is on its way", () => {
  it("US-QS-14 issue 1697 · shows the plant page's shape, its h1 and way back, never the list of plants", async () => {
    renderAt("/collection/plant/p1", EQUIPMENT);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Pflanze");
    expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain("Pflanze wird geladen");
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});
