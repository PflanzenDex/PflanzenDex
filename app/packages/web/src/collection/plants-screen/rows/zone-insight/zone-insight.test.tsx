// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { EMPTY_DISTRIBUTION } from "../../../insights/distribution-test-helpers";
import { ZoneInsightRow, zoneInsightMeta } from "./zone-insight";

afterEach(cleanup);

function Where() {
  return <span data-testid="address">{useLocation().pathname}</span>;
}

const wrap = (ui: React.ReactNode) => (
  <MemoryRouter>
    {ui}
    <Where />
  </MemoryRouter>
);

describe("US-QS-32 · the light-zone row of the plants (F-0114, SG-TOUCH-02)", () => {
  it("US-QS-32 the row is one link named by its visible text, with a chevron, and it is at least 44 px high", () => {
    render(wrap(<ZoneInsightRow distribution={EMPTY_DISTRIBUTION.distribution} />));
    const row = screen.getByRole("link", { name: "Lichtzonen" });
    expect(row.querySelector("svg")).not.toBeNull();
    expect(row.className).toContain("min-h-11");
    expect(row.getAttribute("aria-haspopup")).toBeNull();
  });

  it("US-QS-32 a new account shows the row without a meta line: nothing names a zone it does not have (P-08)", () => {
    expect(zoneInsightMeta(EMPTY_DISTRIBUTION.distribution)).toBeUndefined();
  });

  it("US-QS-32 the meta line names the thinnest zone: 'Am leersten: Zone 4'", () => {
    const distribution = {
      ...EMPTY_DISTRIBUTION.distribution,
      thinnest: [{ name: "Zone 4", count: 1 }],
    } as unknown as typeof EMPTY_DISTRIBUTION.distribution;
    render(wrap(<ZoneInsightRow distribution={distribution} />));
    expect(screen.getByRole("link", { name: "Lichtzonen Am leersten: Zone 4" })).toBeTruthy();
  });

  it("US-QS-32 the whole row pushes the page 'Lichtzonen', /collection/zones (issue 1855)", async () => {
    render(wrap(<ZoneInsightRow distribution={EMPTY_DISTRIBUTION.distribution} />));
    await userEvent.click(screen.getByRole("link", { name: "Lichtzonen" }));
    expect(screen.getByTestId("address").textContent).toBe("/collection/zones");
  });
});
