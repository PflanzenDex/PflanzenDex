// @vitest-environment jsdom
import type { ReactElement } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { CaughtSpecies, MilestoneTree } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import { legacySammlungSheet } from "@/shared/patterns/navigation/navigation/navigation";
import { expectQuietLoadingLine } from "@/shared/testing/quiet-loading-line";
import { Milestones, MilestonesOpener } from "./milestones";
import { MilestonesPage } from "./milestones-page/milestones-page";
import { MilestonesSkeleton } from "./milestones.skeleton";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const view = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

const group = (name: string, german: string | null, species: string[]) => ({
  name,
  german,
  species: species.map((s) => ({ latin: s, german: `${s} de`, speciesId: `id-${s}` })),
});
const tree: MilestoneTree = {
  families: [group("Cactaceae", "Kakteen", ["A a", "A b", "A c", "A d"])],
  genera: [],
  orders: [],
};
const caught = (species: string, date: string | null) =>
  ({ species, caughtDate: { date, source: date ? "caught_at" : "unknown" } }) as CaughtSpecies;

/** The group of one open milestone, by its heading. */
const open = (name: string) => screen.getByRole("region", { name });
const links = (root: HTMLElement) => within(root).queryAllByRole("link");

describe("US-POK-11 milestones with an instruction for action", () => {
  it("US-POK-11 without a tree it says why there are no milestones (P-08, P-10)", () => {
    view(<Milestones caught={[]} tree={null} />);
    expect(screen.getByText(/Meilensteine brauchen den Baum der Arten/)).toBeTruthy();
  });

  it("US-POK-11 an open milestone shows the count, a bar, the task and every missing species as a link to its page", () => {
    view(<Milestones caught={[caught("A a", "2026-01-02")]} tree={tree} />);
    const complete = open("Kakteen: Vollständig");
    expect(within(complete).getByText("1 von 4")).toBeTruthy();
    expect(within(complete).getByText("Noch 3:")).toBeTruthy();
    const bar = within(complete).getByRole("progressbar", {
      name: "Fortschritt Kakteen: Vollständig",
    });
    expect(bar.getAttribute("aria-valuenow")).toBe("25");
    expect(links(complete).map((a) => a.getAttribute("href"))).toEqual([
      "/collection/species/id-A%20b",
      "/collection/species/id-A%20c",
      "/collection/species/id-A%20d",
    ]);
    expect(links(complete)[0]?.textContent).toContain("A b de");
    expect(links(complete)[0]?.querySelector("i")?.textContent).toBe("A b");
  });

  it("US-POK-11 · SG-SHAPE-07 · issue 3272 the count, the bar and the task stand apart, as on the progress card", () => {
    view(<Milestones caught={[caught("A a", "2026-01-02")]} tree={tree} />);
    const bar = within(open("Kakteen: Vollständig")).getByRole("progressbar");
    const block = bar.parentElement as HTMLElement;
    expect(block.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["flex", "flex-col", "gap-1"]),
    );
    expect(block.children).toHaveLength(3);
  });

  it("US-POK-11 a level that needs fewer species than are missing says how many of which are left", () => {
    view(<Milestones caught={[caught("A a", "2026-01-02")]} tree={tree} />);
    const connoisseur = open("Kakteen: Kenner");
    expect(within(connoisseur).getByText("Noch 1 von diesen 3:")).toBeTruthy();
    expect(links(connoisseur)).toHaveLength(3);
  });

  it("US-POK-11 a missing species without a species page is a row without a link (P-08)", () => {
    const bare: MilestoneTree = {
      families: [
        {
          name: "Cactaceae",
          german: "Kakteen",
          species: ["A a", "A b"].map((latin) => ({ latin, german: null, speciesId: null })),
        },
      ],
      genera: [],
      orders: [],
    };
    view(<Milestones caught={[caught("A a", "2026-01-02")]} tree={bare} />);
    const complete = open("Kakteen: Vollständig");
    expect(links(complete)).toHaveLength(0);
    const row = within(complete).getByRole("listitem");
    expect(row.textContent).toBe("A b");
    expect(row.querySelector("i")?.textContent).toBe("A b");
  });

  it("US-POK-11 reached milestones are one row per family with the highest level and the date as its value", () => {
    view(
      <Milestones
        caught={[caught("A a", "2026-01-02"), caught("A b", "2026-02-03")]}
        tree={tree}
      />,
    );
    const reached = screen.getByRole("region", { name: "Erreicht" });
    const rows = within(reached).getAllByRole("listitem");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toBe("Kakteen: Kenner 03.02.2026");
  });

  it("US-POK-11 the newest reached milestone comes first and an unknown date last, with no invented date (P-08)", () => {
    const two: MilestoneTree = {
      families: [
        group("Alt", null, ["O a"]),
        group("Neu", null, ["N a"]),
        group("Ohne", null, ["U a"]),
      ],
      genera: [],
      orders: [],
    };
    view(
      <Milestones
        caught={[caught("O a", "2026-01-02"), caught("N a", "2026-03-04"), caught("U a", null)]}
        tree={two}
      />,
    );
    const rows = within(screen.getByRole("region", { name: "Erreicht" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Neu: Entdeckt 04.03.2026",
      "Alt: Entdeckt 02.01.2026",
      "Ohne: Entdeckt Datum unbekannt",
    ]);
  });

  it("US-QS-32 no milestone view prints a date in the storage form YYYY-MM-DD", () => {
    const { container } = view(
      <Milestones
        caught={[caught("A a", "2026-01-02"), caught("A b", "2026-02-03")]}
        tree={tree}
      />,
    );
    expect(container.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("US-POK-11 without an open or a reached milestone each section says so (P-09)", () => {
    const solo: MilestoneTree = {
      families: [group("Solo", null, ["S s"])],
      genera: [],
      orders: [],
    };
    view(<Milestones caught={[caught("S s", "2026-03-04")]} tree={solo} />);
    const offen = screen.getByRole("region", { name: "Offen" });
    expect(within(offen).getByText("Keine offenen Meilensteine.")).toBeTruthy();
    cleanup();
    view(<Milestones caught={[]} tree={tree} />);
    const erreicht = screen.getByRole("region", { name: "Erreicht" });
    expect(within(erreicht).getByText("Noch keine Meilensteine erreicht.")).toBeTruthy();
  });
});

describe("US-POK-11 the milestones are a page (Q-96)", () => {
  it("US-POK-11 the row Meilensteine is a link to the page, not a button of a layer", () => {
    view(<MilestonesOpener caught={[]} tree={tree} />);
    const link = screen.getByRole("link", { name: "Meilensteine" });
    expect(link.getAttribute("href")).toBe("/collection/milestones");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-POK-11 the old address of the layer leads to the page", () => {
    expect(legacySammlungSheet("/collection", "?view=species&sheet=milestones")).toBe(
      "/collection/milestones",
    );
    expect(legacySammlungSheet("/discover", "?sheet=milestones")).toBeNull();
  });

  it("US-POK-11 the page has its title, a way back to Fortschritt and the sections", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const path = new URL(String(url)).pathname;
        const body =
          path === "/pokedex/ownership"
            ? { ownership: { caught: [], unidentified: [] } }
            : {
                tree: {
                  species: [
                    {
                      speciesId: "s1",
                      latin: "Citrus limon",
                      german: "Zitrone",
                      family: "Rutaceae",
                      genus: "Citrus",
                      order: "Sapindales",
                    },
                  ],
                },
              };
        return new Response(JSON.stringify(body), { status: 200 });
      }),
    );
    render(
      <MemoryRouter initialEntries={["/collection/milestones"]}>
        <Routes>
          <Route
            path="/collection/milestones"
            element={<MilestonesPage api="http://api" token={async () => "tok"} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Meilensteine" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zurück zum Fortschritt" })).toBeTruthy();
    expect(await screen.findByRole("region", { name: "Offen" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Erreicht" })).toBeTruthy();
  });

  it("US-QS-32 the skeleton of the page keeps its shape and its one status", () =>
    expectQuietLoadingLine(<MilestonesSkeleton label="Meilensteine werden geladen …" />));

  it("US-QS-14 issue 1697 · the pushed page shows its skeleton at once, below its header", () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
    render(
      <MemoryRouter initialEntries={["/collection/milestones"]}>
        <MilestonesPage api="http://api" token={async () => "tok"} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Meilensteine" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Meilensteine werden geladen …");
  });

  it("US-QS-14 · DS-52 the skeleton has the shape of the open milestones: a bar and a row each, no picture", () => {
    const { container } = render(<MilestonesSkeleton label="Meilensteine werden geladen …" />);
    expect(container.querySelectorAll('[data-skeleton="bar"]')).toHaveLength(2);
    const groups = container.querySelectorAll("ul");
    expect(groups).toHaveLength(2);
    groups.forEach((group) => expect(group.querySelectorAll("li")).toHaveLength(1));
  });
});
