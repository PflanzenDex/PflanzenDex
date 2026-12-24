// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import type { Replenishment } from "@pflanzendex/core";
import { FeaturesProvider } from "@/shared/data";
import { isTinted } from "@/shared/ui/button.roles";
import { groupsOf, Nachschub, zonesText } from "./nachschub";

afterEach(cleanup);

const zone = (zoneNumber: number, open: number) => ({
  zoneId: `z${zoneNumber}`,
  zoneNumber,
  name: `Zone ${zoneNumber}`,
  open,
  text: `Zone ${zoneNumber} braucht Nachschub.`,
});
/** `discoverZone` defaults to the first zone; `null` = no warned zone has an undecided species (US-ENT-07). */
const replenishment = (
  zones: ReturnType<typeof zone>[],
  discoverZone: number | null = zones[0]?.zoneNumber ?? null,
): Replenishment => ({
  buffer: 2,
  zones,
  discoverZone,
  actions: { discover: discoverZone !== null, suggestions: false },
  nextAction: zones.length ? "Erfasse einen Wunsch." : null,
});

/** `features` are the keeper's switches as the shell provides them (US-ONB-09); without any, every function is on. */
const view = (r: Replenishment, features?: Record<string, boolean>) =>
  render(
    <FeaturesProvider features={features}>
      <MemoryRouter initialEntries={["/collection?view=wishlist"]}>
        <Nachschub replenishment={r} />
      </MemoryRouter>
    </FeaturesProvider>,
  );

describe("US-QS-32 F-0162 Q-110 the Nachschub row", () => {
  it("US-QS-32 Q-110 names the zones as the owner's wording has them", () => {
    expect(zonesText([4])).toBe("Zone 4");
    expect(zonesText([2, 3])).toBe("Zone 2 und 3");
    expect(zonesText([2, 3, 4])).toBe("Zone 2, 3 und 4");
  });

  it("US-QS-32 Q-110 one zone with one wish says 'Für Zone 4 ist nur 1 Wunsch da.'", () => {
    view(replenishment([zone(4, 1)]));
    expect(screen.getByRole("heading", { name: "Nachschub" })).toBeTruthy();
    expect(screen.getByText("Für Zone 4 ist nur 1 Wunsch da.")).toBeTruthy();
  });

  it("US-QS-32 Q-110 three zones without a wish say it in one line", () => {
    view(replenishment([zone(2, 0), zone(3, 0), zone(4, 0)]));
    expect(screen.getByText("Für Zone 2, 3 und 4 ist noch kein Wunsch da.")).toBeTruthy();
  });

  it("US-QS-32 Q-110 zones with different counts get one line each, the emptiest first", () => {
    view(replenishment([zone(2, 1), zone(4, 0)]));
    const lines = screen.getAllByText(/Für Zone/).map((p) => p.textContent);
    expect(lines).toEqual([
      "Für Zone 4 ist noch kein Wunsch da.",
      "Für Zone 2 ist nur 1 Wunsch da.",
    ]);
  });

  it("US-QS-32 Q-110 a buffer above two counts the wishes in the plural", () => {
    view({ ...replenishment([zone(3, 2)]), buffer: 3 });
    expect(screen.getByText("Für Zone 3 sind nur 2 Wünsche da.")).toBeTruthy();
  });

  it("US-QS-32 · SG-LIST-02 J0-37 the card has no add button: the '+' of the top bar adds", () => {
    view(replenishment([zone(2, 1), zone(4, 0)]));
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText("Wunsch erfassen")).toBeNull();
  });

  it("US-QS-32 SG-BTN-02 'Entdecken' is the card's one action, tinted", () => {
    view(replenishment([zone(4, 0)]));
    const discover = screen.getByRole("link", { name: "Entdecken für Zone 4" });
    expect(discover.getAttribute("href")).toBe("/discover?view=suggestions&zone=4");
    expect(isTinted(discover)).toBe(true);
    expect(discover.textContent).toBe("Entdecken");
  });

  it("US-QS-32 Q-110 'Entdecken' is offered only when the catalog offers species for the zone", () => {
    view(replenishment([zone(4, 0)], null));
    expect(screen.queryByRole("link", { name: /Entdecken/ })).toBeNull();
  });

  it("US-WUN-02 US-ENT-07 'Entdecken' links to the discoverZone, not to the first or the emptiest warned zone", () => {
    view(replenishment([zone(2, 1), zone(3, 1), zone(4, 0)], 3));
    const discover = screen.getByRole("link", { name: "Entdecken für Zone 3" });
    expect(discover.getAttribute("href")).toBe("/discover?view=suggestions&zone=3");
    expect(screen.queryByRole("link", { name: "Entdecken für Zone 2" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Entdecken für Zone 4" })).toBeNull();
  });

  it("US-WUN-02 US-ENT-07 no action 'Entdecken' while discoverZone is null, the lines stay", () => {
    view(replenishment([zone(2, 1), zone(4, 0)], null));
    expect(screen.queryByRole("link", { name: /Entdecken/ })).toBeNull();
    expect(screen.getByText("Für Zone 4 ist noch kein Wunsch da.")).toBeTruthy();
  });

  it("US-ONB-09 US-WUN-02 no 'Entdecken' while the function 'discover' is off, the lines stay", () => {
    view(replenishment([zone(4, 0)]), { discover: false });
    expect(screen.queryByRole("link", { name: /Entdecken/ })).toBeNull();
    expect(screen.getByText("Für Zone 4 ist noch kein Wunsch da.")).toBeTruthy();
  });

  it("US-ONB-09 US-WUN-02 'Entdecken' stands while the function 'discover' is on", () => {
    view(replenishment([zone(4, 0)]), { discover: true });
    const discover = screen.getByRole("link", { name: "Entdecken für Zone 4" });
    expect(discover.getAttribute("href")).toBe("/discover?view=suggestions&zone=4");
  });

  it("US-QS-32 P-09 without a shortage the row does not exist", () => {
    const { container } = view(replenishment([]));
    expect(container.querySelector("section")).toBeNull();
  });

  it("US-QS-32 groups zones with the same count together, thinnest group first", () => {
    const groups = groupsOf([zone(2, 1), zone(3, 0), zone(4, 1)]);
    expect(groups.map((g) => [g.open, g.zones.map((z) => z.zoneNumber)])).toEqual([
      [0, [3]],
      [1, [2, 4]],
    ]);
  });
});
