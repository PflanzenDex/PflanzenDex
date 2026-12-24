// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { Distribution } from "@pflanzendex/core";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CollectionPage } from "../collection-page/collection-page";
import { loadDistribution } from "./api/distribution-api";
import { DistributionView } from "./distribution-view/distribution-view";
import { counted, lamp as zone, uncountedPlant } from "./distribution-test-helpers";
import { summaryOf } from "../specimens/tests/plants-test-helpers";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const distribution = (extra: Partial<Distribution> = {}): Distribution => ({
  lightNeedUnknown: [],
  zones: [counted(zone(2), 3), counted(zone(3), 1), counted(zone(4), 1)],
  thinnest: [zone(3), zone(4)],
  notCounted: { cuttingLight: 0, archived: 0, zoneUnknown: 0 },
  cuttingLight: counted(zone(1), 0),
  uncounted: [],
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
  const gap = () =>
    distribution({
      lightNeedUnknown: [{ speciesId: "s9", speciesName: "Bogenhanf" }],
      notCounted: { cuttingLight: 0, archived: 0, zoneUnknown: 1 },
      uncounted: [uncountedPlant("u1", "zoneUnknown", "Bogenhanf")],
    });

  it("names the species whose lux need is unknown with the next step to its care profile, which lands on the field", () => {
    render(
      <MemoryRouter>
        <DistributionView distribution={gap()} />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Lichtbedarf eintragen für „Bogenhanf“" });
    expect(link.getAttribute("href")).toBe("/collection/species/s9?sheet=care&field=lichtbedarf");
  });

  it("US-QS-32 · SG-TOUCH-01 · F-0130 the next step is a tinted button of full size, not a 17 px link inside a footnote", () => {
    render(
      <MemoryRouter>
        <DistributionView distribution={gap()} />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Lichtbedarf eintragen für „Bogenhanf“" });
    const tokens = link.className.split(/\s+/);
    expect(tokens).toContain("min-h-[44px]");
    expect(tokens).toContain("bg-accent");
    expect(link.closest("p")).toBeNull();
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
  it("shows one row per zone 2 to 4 with its count at the trailing edge and marks the thinnest zones", () => {
    render(
      <MemoryRouter>
        <DistributionView distribution={distribution()} />
      </MemoryRouter>,
    );
    const rows = within(screen.getByRole("list", { name: "Pflanzen je Lichtzone" })).getAllByRole(
      "listitem",
    );
    expect(rows.map((z) => z.textContent)).toEqual([
      expect.stringMatching(/^Zone 2\s*3 Pflanzen$/),
      expect.stringMatching(/^Zone 3\s*am leersten\s*1 Pflanze$/),
      expect.stringMatching(/^Zone 4\s*am leersten\s*1 Pflanze$/),
    ]);
    expect(rows[0]?.textContent).not.toContain("am leersten");
  });

  it("names the thinnest zone and the next action (P-09), with a tie with a hint to the wishlist", () => {
    render(
      <MemoryRouter>
        <DistributionView distribution={distribution()} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Zone 3 und Zone 4 sind gleich wenig besetzt/)).toBeTruthy();
    expect(screen.getByText(/auf die Wunschliste/)).toBeTruthy();
  });

  it("US-QS-32 · SG-HEAD-03 the distribution has no heading of its own below the title of its sheet", () => {
    render(
      <MemoryRouter>
        <DistributionView distribution={distribution()} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByRole("region", { name: "Verteilung auf die Lichtzonen" })).toBeTruthy();
  });

  it("without zones for adults: no list, only a hint with action", () => {
    render(
      <MemoryRouter>
        <DistributionView
          distribution={distribution({
            zones: [],
            thinnest: [],
            cuttingLight: null,
            hint: {
              text: "Es gibt keine Lichtzone für erwachsene Pflanzen.",
              nextAction: "Lege mindestens zwei Lichtzonen an.",
            },
          })}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByText(/Lege mindestens zwei Lichtzonen an/)).toBeTruthy();
  });
});

describe("US-QS-07 · DS-32 distribution bars", () => {
  const show = (d: Distribution) =>
    render(
      <MemoryRouter>
        <DistributionView distribution={d} />
      </MemoryRouter>,
    );
  const bars = (container: HTMLElement) =>
    Array.from(container.querySelectorAll<HTMLElement>("[data-bar]"));

  it("US-QS-07 · DS-32 the bar width is a CSS variable, not an inline width", () => {
    const { container } = show(distribution());
    const found = bars(container);
    expect(found).toHaveLength(3);
    expect(found.every((b) => b.style.width === "")).toBe(true);
    expect(found[0]?.style.getPropertyValue("--value")).toBe("100");
    expect(Number(found[1]?.style.getPropertyValue("--value"))).toBeCloseTo(100 / 3, 5);
  });

  it("US-QS-07 · DS-32 a count of 0 renders an empty bar and the highest count a full one, nothing invented", () => {
    const { container } = show(distribution({ zones: [counted(zone(2), 0), counted(zone(3), 4)] }));
    expect(bars(container).map((b) => b.style.getPropertyValue("--value"))).toEqual(["0", "100"]);
  });

  it("US-QS-07 · DS-32 · SG-LIST-05 with all counts 0 no bar is drawn: the rows of zero are hidden (US-QS-32)", () => {
    const { container } = show(distribution({ zones: [counted(zone(2), 0)] }));
    expect(bars(container)).toHaveLength(0);
  });

  it("US-QS-32 · SG-COLOR-04 issue 2166 every zone bar is neutral, also the bars of the other zones; the thinnest zones keep their words only", () => {
    const { container } = show(distribution());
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
        if (path === "/specimens/cards/summary") return response(200, summaryOf([]));
        if (path === "/specimens/distribution")
          return response(200, { distribution: distribution() });
        if (path === "/locations") return response(200, { locations: [] });
        if (path === "/specimens/archived") return response(200, { archived: [] });
        return response(200, { cards: [] });
      }),
    );
    render(page());
    await userEvent.click(
      await screen.findByRole("button", { name: /^Lichtzonen Am leersten: Zone 3, Zone 4/ }),
    );
    expect(
      await screen.findByRole("region", { name: "Verteilung auf die Lichtzonen" }),
    ).toBeTruthy();
    expect(screen.getByText(/Zone 3 und Zone 4 sind gleich wenig besetzt/)).toBeTruthy();
  });

  it("US-LIC-05 the address `in=<zone>` shows the plants of that zone in place of the list and tells the host it is a full view", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const path = new URL(String(url)).pathname;
        if (path === "/specimens/cards/summary") return response(200, summaryOf([]));
        if (path === "/specimens/distribution")
          return response(200, { distribution: distribution() });
        if (path === "/locations") return response(200, { locations: [] });
        if (path === "/specimens/archived") return response(200, { archived: [] });
        return response(200, { cards: [] });
      }),
    );
    const host = { onFullView: vi.fn(), onActions: vi.fn() };
    render(
      <MemoryRouter initialEntries={["/collection?view=plants&in=z2"]}>
        <CollectionPage
          api="http://api"
          token={async () => "tok"}
          onSpeciesChoose={vi.fn()}
          host={host}
        />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { level: 1, name: "Zone 2" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Pflanze z2-0/ }).getAttribute("href")).toBe(
      "/collection/plant/p2-0",
    );
    expect(screen.queryByRole("list", { name: "Pflanzen" })).toBeNull();
    expect(host.onFullView).toHaveBeenLastCalledWith(true);
  });

  it('if the distribution fails, nothing is shown half: error text and "Erneut versuchen"', async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const path = new URL(String(url)).pathname;
        if (path === "/specimens/cards/summary") return response(200, summaryOf([]));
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
