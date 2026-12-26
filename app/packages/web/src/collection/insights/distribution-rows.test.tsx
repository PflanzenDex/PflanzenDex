// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { Distribution } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { DistributionView } from "./distribution-view/distribution-view";
import { counted, lamp as zone, uncountedPlant } from "./distribution-test-helpers";

const distribution = (extra: Partial<Distribution> = {}): Distribution => ({
  lightNeedUnknown: [],
  zones: [counted(zone(2), 3), counted(zone(3), 1), counted(zone(4), 0)],
  thinnest: [zone(4)],
  notCounted: { cuttingLight: 0, archived: 0, zoneUnknown: 0 },
  cuttingLight: counted(zone(1), 0),
  uncounted: [],
  hint: {
    text: "Zone 4 ist am wenigsten besetzt (0).",
    nextAction: "Setze eine Art auf die Wunschliste.",
  },
  ...extra,
});

const show = (d: Distribution) =>
  render(
    <MemoryRouter>
      <DistributionView distribution={d} />
    </MemoryRouter>,
  );

const group = (name: string) => within(screen.getByRole("list", { name }));

afterEach(cleanup);

describe("US-LIC-05 · US-QS-32 the sheet of the light zones: one row per zone, each opens its plants", () => {
  it("a row of a zone with plants links to the list of its plants and replaces the entry of the sheet (SG-NAV-05)", () => {
    show(distribution());
    const link = group("Pflanzen je Lichtzone").getByRole("link", { name: /^Zone 2/ });
    expect(link.getAttribute("href")).toBe("/collection?view=plants&in=z2");
  });

  it("a row of 0 plants has no list to open: it is no link (SG-TOUCH-02)", () => {
    show(distribution());
    const rows = group("Pflanzen je Lichtzone");
    expect(rows.queryByRole("link", { name: /^Zone 4/ })).toBeNull();
    expect(rows.getAllByRole("listitem")).toHaveLength(3);
  });

  it("the group is flat: rounded group, no card fill of its own, neutral bars (SG-LIST-01, SG-COLOR-01)", () => {
    const { container } = show(distribution());
    const section = screen.getByRole("region", { name: "Verteilung auf die Lichtzonen" });
    expect(section.className.split(/\s+/)).not.toContain("bg-secondary");
    expect(section.className.split(/\s+/)).not.toContain("border");
    expect(container.querySelector("ul")?.className).toContain("rounded");
  });
});

describe("US-LIC-05 · Q-88 the cutting light and the plants not counted are set apart", () => {
  const apart = () =>
    distribution({
      cuttingLight: counted(zone(1), 2),
      // A plant stands behind one count (FX-41.7): the two cuttings stand behind Zone 1, the two plants without a zone behind
      // the row of the uncounted.
      uncounted: [uncountedPlant("u1", "zoneUnknown"), uncountedPlant("u2", "zoneUnknown")],
      notCounted: { cuttingLight: 2, archived: 1, zoneUnknown: 2 },
    });

  it("Zone 1 has its own row 'Zone 1 · Stecklingslicht' that is never 'am leersten'", () => {
    show(apart());
    const rows = group("Stecklingslicht und nicht mitgezählte Pflanzen");
    const row = rows.getByRole("link", { name: /^Zone 1 · Stecklingslicht/ });
    expect(row.textContent).toContain("2 Pflanzen");
    expect(row.textContent).not.toContain("am leersten");
    expect(row.getAttribute("href")).toBe("/collection?view=plants&in=z1");
  });

  it("the plants that no zone counts are ONE row with a count that opens the list of them (P-10)", () => {
    show(apart());
    const rows = group("Stecklingslicht und nicht mitgezählte Pflanzen");
    const row = rows.getByRole("link", { name: /2 Pflanzen nicht mitgezählt/ });
    expect(row.getAttribute("href")).toBe("/collection?view=plants&in=uncounted");
    expect(rows.getAllByRole("listitem")).toHaveLength(2);
  });

  it("US-LIC-05 · FX-41.7 a plant stands behind one count: the cuttings are in the row of Zone 1 and not again in the row of the uncounted (issue 1917)", () => {
    show(apart());
    const rows = group("Stecklingslicht und nicht mitgezählte Pflanzen");
    expect(rows.getByRole("link", { name: /^Zone 1 · Stecklingslicht/ }).textContent).toContain(
      "2 Pflanzen",
    );
    expect(rows.queryByRole("link", { name: /4 Pflanzen nicht mitgezählt/ })).toBeNull();
    expect(rows.getByRole("link", { name: /nicht mitgezählt/ }).textContent).toContain(
      "2 Pflanzen",
    );
  });

  it("SG-TOUCH-01 the row of the uncounted plants is a target of 44 px with a chevron", () => {
    show(apart());
    const row = group("Stecklingslicht und nicht mitgezählte Pflanzen").getByRole("link", {
      name: /nicht mitgezählt/,
    });
    expect(row.className.split(/\s+/)).toContain("min-h-11");
    expect(row.querySelector("svg")).not.toBeNull();
  });

  it("archived plants need no mention", () => {
    show(apart());
    expect(screen.queryByText(/archiv/i)).toBeNull();
  });

  it("one plant is counted in the singular", () => {
    show(distribution({ uncounted: [uncountedPlant("u1", "zoneUnknown")] }));
    expect(screen.getByRole("link", { name: /1 Pflanze nicht mitgezählt/ })).toBeTruthy();
  });

  it("US-QS-32 · SG-COPY-05 the rule of precedence is behind 'Mehr erfahren', the visible line is one short line", () => {
    show(apart());
    const rule = screen.getByText(/Stecklingslicht zählt nicht; es zählt die Zone der Pflanze/);
    const details = rule.closest("details");
    expect(details).not.toBeNull();
    expect(within(details as HTMLElement).getByText("Mehr erfahren")).toBeTruthy();
    const line = screen.getByText("So wird gezählt.");
    expect(line.textContent?.length).toBeLessThan(40);
  });

  it("everything counted: no second group and no rule behind 'Mehr erfahren' (SG-COPY-05)", () => {
    show(distribution());
    expect(
      screen.queryByRole("list", { name: "Stecklingslicht und nicht mitgezählte Pflanzen" }),
    ).toBeNull();
    expect(screen.queryByText("Mehr erfahren")).toBeNull();
    expect(screen.queryByText(/nicht mitgezählt/)).toBeNull();
  });

  it("the thinnest zones carry the words 'am leersten', the Zone 1 row does not", () => {
    show(apart());
    expect(group("Pflanzen je Lichtzone").getAllByText("am leersten")).toHaveLength(1);
    expect(
      group("Stecklingslicht und nicht mitgezählte Pflanzen").queryByText("am leersten"),
    ).toBeNull();
  });
});

describe("US-QS-32 · SG-STATE-01 · SG-LIST-05 · F-0132 the sheet while no plant stands in a zone fits the account", () => {
  const noneCounted = (extra: Partial<Distribution>) =>
    distribution({
      zones: [counted(zone(2), 0), counted(zone(3), 0), counted(zone(4), 0)],
      thinnest: [],
      hint: {
        text: "Noch keine Pflanze steht in einer Zone für erwachsene Pflanzen.",
        nextAction: "Lege eine Pflanze an und ordne ihrem Standort eine Lichtzone zu.",
      },
      ...extra,
    });

  it("one plant without a zone: it says so and 'Standort setzen' opens that plant at its location", () => {
    show(
      noneCounted({
        notCounted: { cuttingLight: 0, archived: 0, zoneUnknown: 1 },
        uncounted: [uncountedPlant("u1", "zoneUnknown")],
      }),
    );
    expect(screen.getByText("1 Pflanze ohne Lichtzone.")).toBeTruthy();
    const action = screen.getByRole("link", { name: "Standort setzen" });
    expect(action.getAttribute("href")).toBe("/collection/plant/u1?tab=standort");
    expect(action.className.split(/\s+/)).toContain("bg-accent");
    expect(screen.queryByText(/Lege eine Pflanze an/)).toBeNull();
    expect(screen.queryByRole("list", { name: "Pflanzen je Lichtzone" })).toBeNull();
    expect(
      screen.queryByRole("list", { name: "Stecklingslicht und nicht mitgezählte Pflanzen" }),
    ).toBeNull();
  });

  it("several plants without a zone: counted in the plural, 'Standort setzen' opens the list of them", () => {
    show(
      noneCounted({
        notCounted: { cuttingLight: 0, archived: 0, zoneUnknown: 3 },
        uncounted: [
          uncountedPlant("u1", "zoneUnknown"),
          uncountedPlant("u2", "zoneUnknown"),
          uncountedPlant("u3", "zoneUnknown"),
        ],
      }),
    );
    expect(screen.getByText("3 Pflanzen ohne Lichtzone.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Standort setzen" }).getAttribute("href")).toBe(
      "/collection?view=plants&in=uncounted",
    );
  });

  it("no plant at all: 'Noch keine Pflanze.' and 'Pflanze anlegen', nothing else", () => {
    const { container } = show(noneCounted({}));
    expect(screen.getByText("Noch keine Pflanze.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Pflanze anlegen" }).getAttribute("href")).toBe(
      "/collection?view=plants&sheet=new-plant",
    );
    expect(screen.queryByRole("list")).toBeNull();
    expect(container.querySelectorAll("[data-bar]")).toHaveLength(0);
  });

  it("only plants under cutting light: the line of the core and the Zone 1 row, no advice to create a plant", () => {
    show(
      noneCounted({
        cuttingLight: counted(zone(1), 2),
        notCounted: { cuttingLight: 2, archived: 0, zoneUnknown: 0 },
        uncounted: [],
      }),
    );
    expect(
      screen.getByText("Noch keine Pflanze steht in einer Zone für erwachsene Pflanzen."),
    ).toBeTruthy();
    expect(screen.queryByText(/Lege eine Pflanze an/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Pflanze anlegen" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Pflanzen je Lichtzone" })).toBeNull();
    const rows = group("Stecklingslicht und nicht mitgezählte Pflanzen");
    expect(rows.getAllByRole("listitem")).toHaveLength(1);
    expect(rows.getByRole("link", { name: /^Zone 1 · Stecklingslicht/ })).toBeTruthy();
  });

  it("while one zone holds a plant the zone rows stay, with the zero rows of the others (nothing disappears)", () => {
    show(distribution({ zones: [counted(zone(2), 1), counted(zone(3), 0)], thinnest: [zone(3)] }));
    expect(group("Pflanzen je Lichtzone").getAllByRole("listitem")).toHaveLength(2);
  });
});
