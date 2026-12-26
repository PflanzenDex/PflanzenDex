// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isTinted } from "@/shared/ui/button.roles";
import { createQueryClient } from "../../../shared/data";
import { CarePhasesPage } from "../../phases/care-phases-page/care-phases-page";
import { PhaseOfPlant } from "./plant-phase";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const phase = {
  specimenId: "e1",
  name: "Bogenhanf",
  speciesId: "a1",
  phase: "dormancy",
  locationId: "s1",
  targetLocationId: null,
  nextChange: { date: "2027-03-16", phase: "growth", days: 120 },
};
const location = { id: "s1", name: "Regal Süd", lightZoneId: null, kind: "indoor" };
const token = async () => "tok";

/** Fake server per path: the network is the only foreign system, the components run for real. */
function fakeServer(routes: Record<string, () => Promise<Response>>) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      return (routes[path] ?? (() => response(404, {})))();
    }),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-14 · DS-52 the phase of a plant holds its row while it loads", () => {
  it("US-QS-14 one row stands at once, and the loaded phase takes its place", async () => {
    let answer: (r: Response) => void = () => {};
    const waiting = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    fakeServer({
      "/care-phases": () => waiting,
      "/locations": () => response(200, { locations: [location] }),
    });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter>
          <PhaseOfPlant api="http://api" token={token} specimenId="e1" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    // No wait: the first render draws the row (skeletonAtOnce on a tab the keeper opened, DS-57).
    expect(screen.getByRole("status").querySelectorAll("li")).toHaveLength(1);
    answer(await response(200, { phases: [phase] }));
    await screen.findByText("Ruhephase");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("US-PHA-01 the phase of a plant and the grouping share the query cache", () => {
  it("US-PHA-01 the grouping opens with its own copy after a plant's phase was read (no shape clash)", async () => {
    fakeServer({
      "/care-phases": () => response(200, { phases: [phase] }),
      "/locations": () => response(200, { locations: [location] }),
    });
    // One client for the whole app: the plant's "Pflegephase" part caches a single row, the grouping caches its rows.
    const client = createQueryClient();
    const plant = render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <PhaseOfPlant api="http://api" token={token} specimenId="e1" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Ruhephase")).toBeTruthy();
    plant.unmount();

    render(
      <QueryClientProvider client={client}>
        <CarePhasesPage api="http://api" token={token} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Bogenhanf")).toBeTruthy();
    expect(screen.queryByText("Die Seite konnte nicht geladen werden.")).toBeNull();
  });
});

describe("US-QS-32 a plant without a dormancy period (SG-COPY-05, DS-65)", () => {
  it("US-QS-32 says 'Pflegephase: unbekannt' in one line and offers 'Ruhephase eintragen' as one tinted button (SG-STATE-01)", async () => {
    fakeServer({
      "/care-phases": () => response(200, { phases: [] }),
      "/locations": () => response(200, { locations: [location] }),
    });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter>
          <PhaseOfPlant api="http://api" token={token} specimenId="e1" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect((await screen.findByText("Pflegephase: unbekannt")).textContent).toBe(
      "Pflegephase: unbekannt",
    );
    expect(isTinted(screen.getByRole("link", { name: "Ruhephase eintragen" }))).toBe(true);
    expect(screen.queryByText(/Ruhephasen-Zeitraum/)).toBeNull();
  });

  it("US-QS-32 'Ruhephase eintragen' pushes the care profile page of this plant, as the Pflegeprofil part does (SG-SHEET-01)", async () => {
    fakeServer({
      "/care-phases": () => response(200, { phases: [] }),
      "/locations": () => response(200, { locations: [location] }),
    });
    const Address = () => <span data-testid="address">{useLocation().search}</span>;
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/collection/plant/e1?tab=pflege"]}>
          <PhaseOfPlant api="http://api" token={token} specimenId="e1" />
          <Address />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await userEvent.click(await screen.findByRole("link", { name: "Ruhephase eintragen" }));
    expect(screen.getByTestId("address").textContent).toBe("?tab=pflege&page=care-profile");
  });
});
