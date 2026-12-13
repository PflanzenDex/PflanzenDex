// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../../shared/data";
import { setViewportWidth } from "../../../shared/testing/viewport-mock";
import { AnnouncerProvider } from "../../../shared/platform/announcer/announcer";
import { RouteFocus } from "../../../shared/platform/routing/route-focus/route-focus";
import { AnniversaryPage, AnniversaryTile } from "./anniversary-tile";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const token = async () => "tok";
const item = (over: object = {}) => ({
  specimenId: "s1",
  name: "Aloe",
  months: 12,
  date: "2026-04-10",
  caughtOn: "2025-04-10",
  first: null,
  latest: null,
  ...over,
});

/** Answers the anniversaries with `body` and counts the reads. */
function server(body: unknown) {
  const reads = vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify(body), { status: 200 }),
  );
  vi.stubGlobal("fetch", reads);
  return reads;
}

/** The address, so that a test sees where a step led. */
function Where() {
  return (
    <span hidden data-testid="where">
      {useLocation().pathname}
    </span>
  );
}
function Back() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(-1)}>
      Zurück
    </button>
  );
}

/** The area's tile (a link to the page, named by its count and label) and the page, as "Heute" wires them. */
function today(start = "/today") {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <AnnouncerProvider>
        <MemoryRouter initialEntries={[start]}>
          <main id="inhalt" tabIndex={-1}>
            <RouteFocus titleOf={() => "Heute"} />
            <Routes>
              <Route
                path="/today"
                element={
                  <>
                    <h1>Heute</h1>
                    <AnniversaryTile
                      api="http://api"
                      token={token}
                      tile={(count, label, section) => (
                        <Link id={`today-${section}-tile`} to={`/today/${section}`}>
                          {`${count} ${label}`}
                        </Link>
                      )}
                    />
                  </>
                }
              />
              <Route
                path="/today/anniversaries"
                element={
                  <>
                    <h1>Jubiläen</h1>
                    <Back />
                    <AnniversaryPage api="http://api" token={token} />
                  </>
                }
              />
            </Routes>
            <Where />
          </main>
        </MemoryRouter>
      </AnnouncerProvider>
    </QueryClientProvider>,
  );
}

describe("US-ACH-06 anniversaries as a tile on Heute (issue 1662)", () => {
  it("US-ACH-06 US-QS-18 shows the tile with the number of anniversaries; it opens the page with the entries, and Back returns the focus to the tile", async () => {
    setViewportWidth(360);
    server({
      calmMode: false,
      items: [item(), item({ specimenId: "s2", name: "Farn", months: 6 })],
    });
    today();
    const opener = await screen.findByRole("link", { name: "2 Jubiläen" });
    expect(opener.getAttribute("href")).toBe("/today/anniversaries");
    await userEvent.click(opener);
    expect(await screen.findByRole("heading", { level: 1, name: "Jubiläen" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("„Aloe“ ist 1 Jahr bei dir.")).toBeTruthy();
    expect(screen.getByText("„Farn“ ist ein halbes Jahr bei dir.")).toBeTruthy();
    // US-QS-32: the whole row is the plant's link, with no "Zur Sammlung" button beside it.
    const plant = screen.getByRole("link", { name: /„Aloe“ ist 1 Jahr bei dir/ });
    expect(plant.getAttribute("href")).toBe("/collection/plant/s1");
    expect(screen.queryByRole("button", { name: /Zur Sammlung/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    expect(screen.getByTestId("where").textContent).toBe("/today");
    const again = await screen.findByRole("link", { name: "2 Jubiläen" });
    await waitFor(() => expect(document.activeElement).toBe(again));
  });

  it("US-ACH-06 names the tile by its count: 1 Jubiläum, 2 Jubiläen (US-QS-32, issue 2163)", async () => {
    setViewportWidth(360);
    server({ calmMode: false, items: [item()] });
    const one = today();
    expect(await screen.findByRole("link", { name: "1 Jubiläum" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "1 Jubiläen" })).toBeNull();
    one.unmount();
    cleanup();
    server({
      calmMode: false,
      items: [item(), item({ specimenId: "s2", name: "Farn", months: 6 })],
    });
    today();
    expect(await screen.findByRole("link", { name: "2 Jubiläen" })).toBeTruthy();
  });

  it("US-ACH-06 shows no tile without anniversaries and none in calm mode (issue 1662)", async () => {
    setViewportWidth(360);
    for (const body of [{ calmMode: false, items: [] }, { calmMode: true }]) {
      const reads = server(body);
      const view = today();
      await waitFor(() => expect(reads).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 100));
      expect(screen.queryByRole("link", { name: /Jubiläum|Jubiläen/ })).toBeNull();
      view.unmount();
      cleanup();
    }
  });
});

describe("US-QS-18 F-0103 the page of the anniversaries at its address", () => {
  it("US-QS-18 F-0103 an address with no anniversary shows the page with its empty line and the way to Heute, not a silent fallback", async () => {
    setViewportWidth(360);
    server({ calmMode: false, items: [] });
    today("/today/anniversaries");
    expect(await screen.findByText("Gerade gibt es kein Jubiläum.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Zu Heute" }));
    expect(screen.getByTestId("where").textContent).toBe("/today");
  });

  it("US-QS-18 F-0103 calm mode switched on meanwhile shows the same empty page, and a failed read says so with a retry (P-10)", async () => {
    setViewportWidth(360);
    server({ calmMode: true });
    today("/today/anniversaries");
    expect(await screen.findByText("Gerade gibt es kein Jubiläum.")).toBeTruthy();
    cleanup();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(
        async () =>
          new Response(
            JSON.stringify({ error: { code: "system.unexpected", text: "Hat nicht geklappt." } }),
            {
              status: 500,
            },
          ),
      ),
    );
    today("/today/anniversaries");
    expect(await screen.findByRole("button", { name: /Erneut versuchen/ })).toBeTruthy();
  });
});
