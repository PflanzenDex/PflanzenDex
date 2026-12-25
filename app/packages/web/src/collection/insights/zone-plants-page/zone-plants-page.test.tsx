// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Distribution } from "@pflanzendex/core";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import {
  PLANTS_MODE_ADDRESS,
  ZONES_PATH,
} from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { counted, lamp, uncountedPlant } from "../distribution-test-helpers";
import { ZonePlantsPage } from "./zone-plants-page";

// The plant of the cutting light stands behind Zone 1 only; the list of the plants that no zone counts holds the plants whose zone
// is unknown (FX-41.7, issue 1917): a plant stands behind one count.
const distribution = (extra: Partial<Distribution> = {}): Distribution => ({
  lightNeedUnknown: [],
  zones: [counted(lamp(2), 2), counted(lamp(3), 0)],
  thinnest: [lamp(3)],
  notCounted: { cuttingLight: 1, archived: 0, zoneUnknown: 1 },
  cuttingLight: counted(lamp(1), 1),
  uncounted: [uncountedPlant("u1", "zoneUnknown")],
  hint: {
    text: "Zone 3 ist am wenigsten besetzt (0).",
    nextAction: "Setze eine Art auf die Wunschliste.",
  },
  ...extra,
});

function Where() {
  const { pathname, search } = useLocation();
  return <span data-testid="address">{`${pathname}${search}`}</span>;
}

const show = (
  id: string,
  entries: Parameters<typeof MemoryRouter>[0]["initialEntries"] = ["/"],
  shown: Distribution = distribution(),
) =>
  render(
    <MemoryRouter initialEntries={entries} initialIndex={(entries?.length ?? 1) - 1}>
      <ZonePlantsPage id={id} distribution={shown} />
      <Where />
    </MemoryRouter>,
  );

afterEach(cleanup);

describe("US-LIC-05 the plants behind a row of the page 'Lichtzonen' are a page of the Sammlung", () => {
  it("a zone: its name is the one heading, every plant is a row that opens its page and says where it stands", () => {
    show("z2");
    expect(screen.getByRole("heading", { level: 1, name: "Zone 2" })).toBeTruthy();
    const rows = within(screen.getByRole("list", { name: "Pflanzen in Zone 2" })).getAllByRole(
      "link",
    );
    expect(rows.map((r) => r.getAttribute("href"))).toEqual([
      "/collection/plant/p2-0",
      "/collection/plant/p2-1",
    ]);
    expect(rows[0]?.textContent).toContain("Pflanze z2-0");
    expect(rows[0]?.textContent).toContain("Regal");
  });

  it("the cutting light is a list of its own, named 'Zone 1 · Stecklingslicht'", () => {
    show("z1");
    expect(
      screen.getByRole("heading", { level: 1, name: "Zone 1 · Stecklingslicht" }),
    ).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("the plants that no zone counts: each names its reason and opens the place where its zone is set (P-09, P-10)", () => {
    show("uncounted");
    expect(screen.getByRole("heading", { level: 1, name: "Nicht mitgezählt" })).toBeTruthy();
    const rows = within(
      screen.getByRole("list", { name: "Nicht mitgezählte Pflanzen" }),
    ).getAllByRole("link");
    expect(rows.map((r) => r.getAttribute("href"))).toEqual(["/collection/plant/u1?tab=standort"]);
    expect(rows[0]?.textContent).toContain("Lichtzone unbekannt");
    expect(rows[0]?.textContent).toContain("Zone setzen");
  });

  it("US-LIC-05 · FX-41.7 a cutting under the cutting light shows no 'Zone setzen': a zone does not count it (issue 1917)", () => {
    show("z1");
    const rows = screen.getAllByRole("link");
    expect(rows.map((r) => r.getAttribute("href"))).toEqual(["/collection/plant/p1-0"]);
    expect(screen.queryByText("Zone setzen")).toBeNull();
  });

  it("US-LIC-05 · FX-41.7 a cutting named in the list of the uncounted (no Zone 1 in the account) says its reason and offers no zone", () => {
    show(
      "uncounted",
      ["/"],
      distribution({
        cuttingLight: null,
        notCounted: { cuttingLight: 1, archived: 0, zoneUnknown: 1 },
        uncounted: [
          uncountedPlant("c1", "cuttingLight", "Steckling"),
          uncountedPlant("u1", "zoneUnknown"),
        ],
      }),
    );
    const [cutting, unknown] = within(
      screen.getByRole("list", { name: "Nicht mitgezählte Pflanzen" }),
    ).getAllByRole("link");
    expect(cutting?.getAttribute("href")).toBe("/collection/plant/c1");
    expect(cutting?.textContent).toContain("Stecklingslicht");
    expect(cutting?.textContent).not.toContain("Zone setzen");
    expect(unknown?.getAttribute("href")).toBe("/collection/plant/u1?tab=standort");
    expect(unknown?.textContent).toContain("Zone setzen");
  });

  it("US-LIC-05 · FX-41.7 a plant stands behind one count: the plant of Zone 1 is not in the list of the uncounted (issue 1917)", () => {
    show("z1");
    expect(screen.getByText("Pflanze z1-0")).toBeTruthy();
    cleanup();
    show("uncounted");
    expect(screen.queryByText("Pflanze z1-0")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("SG-TOUCH-01 every row is a target of 44 px", () => {
    show("uncounted");
    for (const row of screen.getAllByRole("link"))
      expect(row.className.split(/\s+/)).toContain("min-h-11");
  });

  it("a zone that holds no plant says so and leads back to the Sammlung (P-09)", () => {
    show("z3");
    expect(screen.getByText("Hier steht keine Pflanze mehr")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zur Sammlung" }).getAttribute("href")).toBe(
      PLANTS_MODE_ADDRESS,
    );
  });

  it("an address that names no zone keeps its address, says so and leads back (SG-NAV-09, P-10)", () => {
    show("gibt-es-nicht");
    expect(screen.getByText("Diese Lichtzone gibt es nicht in deiner Sammlung")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zur Sammlung" })).toBeTruthy();
  });

  it("US-QS-32 · SG-HEAD-04 the chevron names the page 'Lichtzonen' and goes one entry back when the list was pushed from it", async () => {
    // The query of the entry below tells a step back apart from a replacement by the address of the page.
    show("z2", [
      `${ZONES_PATH}?below=1`,
      { pathname: "/collection", search: "?view=plants&in=z2", state: pushedState() },
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Lichtzonen" }));
    expect(screen.getByTestId("address").textContent).toBe(`${ZONES_PATH}?below=1`);
  });

  it("US-QS-32 · SG-NAV-05 Back of a direct link replaces the list by the page 'Lichtzonen' and never leaves the app", async () => {
    show("z2", ["/collection?view=plants&in=z2"]);
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Lichtzonen" }));
    expect(screen.getByTestId("address").textContent).toBe(ZONES_PATH);
  });
});
