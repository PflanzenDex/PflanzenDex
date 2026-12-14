// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { LightZone, Distribution } from "@pflanzendex/core";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CollectionPage } from "../collection-page/collection-page";
import { loadDistribution } from "./api/distribution-api";
import { DistributionView } from "./distribution-view/distribution-view";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { setViewportWidth } from "@/shared/testing/viewport-mock";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const zone = (n: number): LightZone => ({
  id: `z${n}`,
  name: `Lampe ${n}`,
  luxCeiling: 1000 * n,
  ppfd: null,
  sortOrder: n,
});
const distribution = (extra: Partial<Distribution> = {}): Distribution => ({
  lightNeedUnknown: [],
  zones: [
    { zone: zone(2), count: 3 },
    { zone: zone(3), count: 1 },
    { zone: zone(4), count: 1 },
  ],
  thinnest: [zone(3), zone(4)],
  notCounted: { cuttingLight: 0, archived: 0, zoneUnknown: 0 },
  hint: {
    text: "Zone 3 und Zone 4 sind gleich wenig besetzt (je 1).",
    nextAction: "Setze Arten für diese Zonen auf die Wunschliste.",
  },
  ...extra,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-LIC-01 the distribution names the species without lux need (P-08, P-09)", () => {
  it("names the species whose lux need is unknown on the not-counted line, with the next step to its care profile", () => {
    render(
      <MemoryRouter>
        <DistributionView
          distribution={distribution({
            lightNeedUnknown: [{ speciesId: "s9", speciesName: "Bogenhanf" }],
            notCounted: { cuttingLight: 0, archived: 0, zoneUnknown: 1 },
          })}
        />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Lichtbedarf eintragen für „Bogenhanf“" });
    expect(link.getAttribute("href")).toBe("/collection/species/s9?sheet=care");
    expect(screen.getByText(/Nicht mitgezählt: 1 mit unbekannter Zone/)).toBeTruthy();
  });

  it("US-QS-32 · SG-TOUCH-01 · F-0130 the next step is a tinted button of full size, not a 17 px link inside a footnote", () => {
    render(
      <MemoryRouter>
        <DistributionView
          distribution={distribution({
            lightNeedUnknown: [{ speciesId: "s9", speciesName: "Bogenhanf" }],
            notCounted: { cuttingLight: 0, archived: 0, zoneUnknown: 1 },
          })}
        />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Lichtbedarf eintragen für „Bogenhanf“" });
    const tokens = link.className.split(/\s+/);
    expect(tokens).toContain("min-h-[44px]");
    expect(tokens).toContain("bg-accent");
    expect(link.closest("p")).toBeNull();
  });
});

describe("US-QS-14 the distribution inside the page card", () => {
  it("is a flat tinted surface without its own border or card fill", () => {
    render(<DistributionView distribution={distribution()} />);
    const box = screen.getByRole("region", { name: "Verteilung auf die Lichtzonen" });
    expect(box.className).toContain("bg-secondary");
    expect(box.className).not.toContain("border-border");
    expect(box.className).not.toContain("bg-card");
  });
});

describe("US-LIC-02 client of the distribution API", () => {
  it("loads the distribution with bearer token", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      response(200, { distribution: distribution() }),
    );
    const r = await loadDistribution("http://api", "tok", fetchFn);
    expect(r).toMatchObject({ ok: true, value: { thinnest: [{ id: "z3" }, { id: "z4" }] } });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toBe("http://api/specimens/distribution");
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe("Bearer tok");
  });

  it("a server error stays an error with code, no empty distribution (P-10)", async () => {
    const error = { code: "server.error", text: "Nicht ladbar." };
    const fetchFn = vi.fn<typeof fetch>(async () => response(500, { error }));
    expect(await loadDistribution("http://api", "tok", fetchFn)).toMatchObject({
      ok: false,
      error: { code: "server.error" },
    });
  });
});

describe("US-LIC-02 view of the distribution", () => {
  it("shows the number of specimens per zone 2 to 4 and marks the thinnest zones", () => {
    render(<DistributionView distribution={distribution()} />);
    const list = screen.getByRole("list", { name: "Pflanzen je Lichtzone" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows.map((z) => z.textContent)).toEqual([
      expect.stringContaining("Zone 2: 3 Pflanzen"),
      expect.stringContaining("Zone 3: 1 Pflanze"),
      expect.stringContaining("Zone 4: 1 Pflanze"),
    ]);
    expect(rows[1]?.textContent).toContain("am leersten");
    expect(rows[0]?.textContent).not.toContain("am leersten");
  });

  it("names the thinnest zone and the next action (P-09), with a tie with a hint to the wishlist", () => {
    render(<DistributionView distribution={distribution()} />);
    expect(screen.getByText(/Zone 3 und Zone 4 sind gleich wenig besetzt/)).toBeTruthy();
    expect(screen.getByText(/auf die Wunschliste/)).toBeTruthy();
  });

  it("names the specimens that were not counted, one line, archived ones need no mention (P-10, F-0130)", () => {
    render(
      <DistributionView
        distribution={distribution({
          notCounted: { cuttingLight: 2, archived: 1, zoneUnknown: 3 },
        })}
      />,
    );
    const rest = screen.getByText(/Nicht mitgezählt/);
    expect(rest.textContent).toContain("2 unter Stecklingslicht");
    expect(rest.textContent).toContain("3 mit unbekannter Zone");
    expect(rest.textContent).not.toContain("archiviert");
  });

  it("US-QS-32 · SG-COPY-05 the rule of precedence is behind 'Mehr erfahren', the line itself names only the counts", () => {
    render(
      <DistributionView
        distribution={distribution({
          notCounted: { cuttingLight: 2, archived: 0, zoneUnknown: 0 },
        })}
      />,
    );
    const rule = screen.getByText(/Stecklingslicht zählt nicht; es zählt die Zone der Pflanze/);
    const details = rule.closest("details");
    expect(details).not.toBeNull();
    expect(within(details as HTMLElement).getByText("Mehr erfahren")).toBeTruthy();
    expect(screen.getByText(/Nicht mitgezählt/).closest("details")).toBeNull();
  });

  it("US-QS-32 · SG-HEAD-03 the distribution has no heading of its own below the title of its sheet", () => {
    render(<DistributionView distribution={distribution()} />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByRole("region", { name: "Verteilung auf die Lichtzonen" })).toBeTruthy();
  });

  it("US-BES-08 the note about unknown zones says where the incomplete specimens are named (P-09, P-10)", () => {
    render(
      <DistributionView
        distribution={distribution({
          notCounted: { cuttingLight: 2, archived: 1, zoneUnknown: 3 },
        })}
      />,
    );
    expect(screen.getByText(/Nicht mitgezählt/).textContent).toContain(
      "3 mit unbekannter Zone (siehe Hinweise)",
    );
  });

  it("US-BES-08 without unknown zones the note does not mention the hints", () => {
    render(
      <DistributionView
        distribution={distribution({
          notCounted: { cuttingLight: 2, archived: 0, zoneUnknown: 0 },
        })}
      />,
    );
    expect(screen.getByText(/Nicht mitgezählt/).textContent).not.toContain("Hinweise");
  });

  it("shows nothing about the not counted when everything is counted", () => {
    render(<DistributionView distribution={distribution()} />);
    expect(screen.queryByText(/Nicht mitgezählt/)).toBeNull();
  });

  it("without zones for adults: no list, only a hint with action", () => {
    render(
      <DistributionView
        distribution={distribution({
          zones: [],
          thinnest: [],
          hint: {
            text: "Es gibt keine Lichtzone für erwachsene Pflanzen.",
            nextAction: "Lege mindestens zwei Lichtzonen an.",
          },
        })}
      />,
    );
    expect(screen.queryByRole("list", { name: "Pflanzen je Lichtzone" })).toBeNull();
    expect(screen.getByText(/Lege mindestens zwei Lichtzonen an/)).toBeTruthy();
  });
});

describe("US-QS-32 · SG-STATE-01 · SG-LIST-05 · F-0132 the sheet while no plant stands in a zone fits the account", () => {
  const noneCounted = (notCounted: Distribution["notCounted"]) =>
    distribution({
      zones: [
        { zone: zone(2), count: 0 },
        { zone: zone(3), count: 0 },
        { zone: zone(4), count: 0 },
      ],
      thinnest: [],
      notCounted,
      hint: {
        text: "Noch keine Pflanze steht in einer Zone für erwachsene Pflanzen.",
        nextAction: "Lege eine Pflanze an und ordne ihrem Standort eine Lichtzone zu.",
      },
    });
  const show = (d: Distribution) =>
    render(
      <MemoryRouter>
        <DistributionView distribution={d} />
      </MemoryRouter>,
    );

  it("a plant without a zone: it says so and offers 'Standort setzen'; no advice to create a plant, no zero rows", () => {
    show(noneCounted({ cuttingLight: 0, archived: 0, zoneUnknown: 1 }));
    expect(screen.getByText("1 Pflanze ohne Lichtzone.")).toBeTruthy();
    const action = screen.getByRole("link", { name: "Standort setzen" });
    expect(action.getAttribute("href")).toBe("/today/hints");
    expect(action.className.split(/\s+/)).toContain("bg-accent");
    expect(screen.queryByText(/Lege eine Pflanze an/)).toBeNull();
    expect(screen.queryByRole("list", { name: "Pflanzen je Lichtzone" })).toBeNull();
    expect(screen.queryByText(/Zone 2: 0 Pflanzen/)).toBeNull();
  });

  it("several plants without a zone are counted in the plural", () => {
    show(noneCounted({ cuttingLight: 0, archived: 0, zoneUnknown: 3 }));
    expect(screen.getByText("3 Pflanzen ohne Lichtzone.")).toBeTruthy();
  });

  it("no plant at all: 'Noch keine Pflanze.' and 'Pflanze anlegen', nothing else", () => {
    const { container } = show(noneCounted({ cuttingLight: 0, archived: 0, zoneUnknown: 0 }));
    expect(screen.getByText("Noch keine Pflanze.")).toBeTruthy();
    const action = screen.getByRole("link", { name: "Pflanze anlegen" });
    expect(action.getAttribute("href")).toBe("/collection?view=plants&sheet=new-plant");
    expect(screen.queryByRole("list", { name: "Pflanzen je Lichtzone" })).toBeNull();
    expect(container.querySelectorAll("[data-bar]")).toHaveLength(0);
    expect(screen.queryByText(/Nicht mitgezählt/)).toBeNull();
  });

  it("only plants under cutting light: the core's one line and the count, no advice to create a plant", () => {
    show(noneCounted({ cuttingLight: 2, archived: 0, zoneUnknown: 0 }));
    expect(
      screen.getByText("Noch keine Pflanze steht in einer Zone für erwachsene Pflanzen."),
    ).toBeTruthy();
    expect(screen.getByText(/Nicht mitgezählt: 2 unter Stecklingslicht/)).toBeTruthy();
    expect(screen.queryByText(/Lege eine Pflanze an/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Pflanze anlegen" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Pflanzen je Lichtzone" })).toBeNull();
  });

  it("while one zone holds a plant the zone rows stay, with the zero rows of the others (nothing disappears)", () => {
    show(
      distribution({
        zones: [
          { zone: zone(2), count: 1 },
          { zone: zone(3), count: 0 },
        ],
        thinnest: [zone(3)],
      }),
    );
    expect(
      within(screen.getByRole("list", { name: "Pflanzen je Lichtzone" })).getAllByRole("listitem"),
    ).toHaveLength(2);
  });
});

describe("US-QS-07 · DS-32 distribution bars", () => {
  const bars = (container: HTMLElement) =>
    Array.from(container.querySelectorAll<HTMLElement>("[data-bar]"));

  it("US-QS-07 · DS-32 the bar width is a CSS variable, not an inline width", () => {
    const { container } = render(<DistributionView distribution={distribution()} />);
    const found = bars(container);
    expect(found).toHaveLength(3);
    expect(found.every((b) => b.style.width === "")).toBe(true);
    expect(found[0]?.style.getPropertyValue("--value")).toBe("100");
    expect(Number(found[1]?.style.getPropertyValue("--value"))).toBeCloseTo(100 / 3, 5);
  });

  it("US-QS-07 · DS-32 a count of 0 renders an empty bar and the highest count a full one, nothing invented", () => {
    const { container } = render(
      <DistributionView
        distribution={distribution({
          zones: [
            { zone: zone(2), count: 0 },
            { zone: zone(3), count: 4 },
          ],
        })}
      />,
    );
    expect(bars(container).map((b) => b.style.getPropertyValue("--value"))).toEqual(["0", "100"]);
  });

  it("US-QS-07 · DS-32 · SG-LIST-05 with all counts 0 no bar is drawn: the rows of zero are hidden (US-QS-32)", () => {
    const { container } = render(
      <MemoryRouter>
        <DistributionView
          distribution={distribution({
            zones: [{ zone: zone(2), count: 0 }],
          })}
        />
      </MemoryRouter>,
    );
    expect(bars(container)).toHaveLength(0);
  });

  it("US-QS-32 · SG-COLOR-04 issue 2166 every zone bar is neutral, also the bars of the other zones; the thinnest zones keep their words only", () => {
    const { container } = render(<DistributionView distribution={distribution()} />);
    const found = bars(container);
    expect(found).toHaveLength(3);
    for (const bar of found) {
      const tokens = bar.className.split(" ");
      expect(tokens).toContain("bg-muted-foreground");
      expect(tokens).not.toContain("bg-primary");
      expect(tokens).not.toContain("bg-warning");
    }
  });
});

describe("US-LIC-02 collection page shows the distribution", () => {
  const page = () => (
    <MemoryRouter>
      <CollectionPage api="http://api" token={async () => "tok"} onSpeciesChoose={vi.fn()} />
    </MemoryRouter>
  );

  it("loads cards, locations and distribution and shows the distribution above the list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const path = new URL(String(url)).pathname;
        if (path === "/specimens/distribution")
          return response(200, { distribution: distribution() });
        if (path === "/locations") return response(200, { locations: [] });
        if (path === "/specimens/archived") return response(200, { archived: [] });
        return response(200, { cards: [] });
      }),
    );
    render(page());
    await userEvent.click(
      await screen.findByRole("button", { name: /^Lichtzonen Zone 3, Zone 4 am leersten/ }),
    );
    expect(
      await screen.findByRole("region", { name: "Verteilung auf die Lichtzonen" }),
    ).toBeTruthy();
    expect(screen.getByText(/Zone 3 und Zone 4 sind gleich wenig besetzt/)).toBeTruthy();
  });

  it('if the distribution fails, nothing is shown half: error text and "Erneut versuchen"', async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const path = new URL(String(url)).pathname;
        if (path === "/specimens/distribution")
          return response(500, {
            error: { code: "server.error", text: "Verteilung nicht ladbar." },
          });
        if (path === "/locations") return response(200, { locations: [] });
        if (path === "/specimens/archived") return response(200, { archived: [] });
        return response(200, { cards: [] });
      }),
    );
    render(page());
    expect((await screen.findByRole("alert")).textContent).toContain("Verteilung nicht ladbar.");
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });
});

describe("US-QS-15 SG-TYPE-05 the line of a zone breaks only between its parts (issue 2675)", () => {
  it("US-QS-15 at 360 px the count of the thinnest zone and 'am leersten' are one part each", () => {
    setViewportWidth(360);
    render(<DistributionView distribution={distribution()} />);
    const rows = within(screen.getByRole("list", { name: "Pflanzen je Lichtzone" })).getAllByRole(
      "listitem",
    );
    expectWholeParts(rows[1] as HTMLElement, ["Zone 3: 1 Pflanze ·", "am leersten"]);
    expect(rows[0]?.querySelector("[data-meta-part]")).toBeNull();
  });
});
