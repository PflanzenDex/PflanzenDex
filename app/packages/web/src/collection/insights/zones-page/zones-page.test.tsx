// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Distribution } from "@pflanzendex/core";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZONES_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";
import { counted, lamp, uncountedPlant } from "../distribution-test-helpers";
import { summaryOf } from "../../specimens/tests/plants-test-helpers";
import { ZonesPage } from "./zones-page";

const distribution: Distribution = {
  zones: [counted(lamp(2), 2), counted(lamp(3), 0)],
  thinnest: [lamp(3)],
  notCounted: { cuttingLight: 1, archived: 0, zoneUnknown: 1 },
  cuttingLight: counted(lamp(1), 1),
  uncounted: [uncountedPlant("u1", "zoneUnknown")],
  lightNeedUnknown: [],
  hint: { text: "Zone 3 ist am wenigsten besetzt (0).", nextAction: "Setze eine Art auf." },
};

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

function fakeServer(answer: () => Promise<Response> = () => response(200, { distribution })) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/specimens/distribution") return answer();
      if (path === "/specimens/cards/summary") return response(200, summaryOf([]));
      if (path === "/locations") return response(200, { locations: [] });
      if (path === "/specimens/archived") return response(200, { archived: [] });
      return response(404, {});
    }),
  );
}

function Where() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <span data-testid="address">{`${pathname}${search}`}</span>
      <button type="button" onClick={() => void navigate(-1)}>
        system back
      </button>
    </>
  );
}

const address = () => screen.getByTestId("address").textContent;
const view = () =>
  render(
    <MemoryRouter initialEntries={[ZONES_PATH]}>
      <ZonesPage api="http://api" token={async () => "tok"} />
      <Where />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · US-QS-19 'Lichtzonen' is a page of the Sammlung, not a sheet (SG-NAV-04, issue 1855)", () => {
  it("US-QS-32 it has one heading, the zone rows and the row to manage, and opens no dialog", async () => {
    fakeServer();
    view();
    expect(await screen.findByRole("link", { name: /Zone 2/ })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Lichtzonen" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Zone 1/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Standorte und Lichtzonen verwalten" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-32 · US-LIC-05 a row of a zone opens the list of its plants as a step: Back returns to the zones (SG-NAV-05)", async () => {
    fakeServer();
    view();
    await userEvent.click(await screen.findByRole("link", { name: /Zone 2/ }));
    expect(address()).toBe("/collection?view=plants&in=z2");
    await userEvent.click(screen.getByRole("button", { name: "system back" }));
    expect(address()).toBe("/collection/zones");
  });

  it("US-QS-32 the row to manage opens the locations and light zones", async () => {
    fakeServer();
    view();
    const manage = await screen.findByRole("link", { name: "Standorte und Lichtzonen verwalten" });
    expect(manage.getAttribute("href")).toBe("/collection?view=plants&manage=locations");
  });

  it("US-QS-32 the chevron leads to the plants (SG-NAV-05, DS-59)", async () => {
    fakeServer();
    view();
    await userEvent.click(await screen.findByRole("button", { name: "Zurück zur Sammlung" }));
    expect(address()).toBe("/collection?view=plants");
  });

  it("US-QS-32 · SG-STATE-02 a slow load shows the shape of the page at once, with one status", async () => {
    fakeServer(() => response(200, { distribution }));
    delayLoads();
    view();
    expect(screen.getByRole("heading", { level: 1, name: "Lichtzonen" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Lichtzonen werden geladen");
  });

  it("US-QS-14 issue 1697 · DS-52 the zone rows of the skeleton are a name over a thin bar, the last with the words of the thinnest zone", () => {
    fakeServer(() => response(200, { distribution }));
    delayLoads();
    view();
    const bars = [...document.querySelectorAll('[data-skeleton="bar"]')];
    expect(bars).toHaveLength(3);
    const lines = bars.map(
      (bar) => bar.parentElement?.querySelectorAll("[data-skeleton-line]").length,
    );
    expect(lines).toEqual([1, 1, 2]);
  });

  it("US-QS-32 · P-10 a failed load says so and offers a retry", async () => {
    fakeServer(() => response(500, { error: { code: "server.error", text: "Kaputt." } }));
    view();
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });
});
