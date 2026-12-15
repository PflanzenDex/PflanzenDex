// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { DiscoverArea } from "./discover-area";
import { DISCOVER_VIEW_KEY } from "./discover-view";

// "Entdecken" with a pushed species page beside it (US-QS-32, DS-59, SG-NAV-04): the catalog stays in the content column, the
// page is in the pane from 1024 px.
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const emptyDeck = {
  deck: 1,
  suggestions: [],
  zoneFilter: null,
  empty: {
    reason: "all_decided",
    text: "Keine neuen Vorschläge.",
    nextAction: "Schlage eine Art vor.",
  },
};

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/discover/suggestions") return response(200, emptyDeck);
      return path === "/species" ? response(200, { species: [] }) : response(200, {});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Probe() {
  const l = useLocation();
  return <p data-testid="address">{l.pathname + l.search}</p>;
}

const renderAt = (path: string, page: boolean) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AnnouncerProvider>
        <DiscoverArea
          api="http://api"
          token={async () => "tok"}
          onChoose={() => {}}
          profileSection={() => null}
          {...(page ? { page: <h2>Seite der Art</h2> } : {})}
        />
        <Probe />
      </AnnouncerProvider>
    </MemoryRouter>,
  );

describe("US-QS-32 · DS-59 Entdecken with a pushed species page beside the catalog", () => {
  it("US-QS-32 from 1024 px the page stands in the pane and the catalog stays in the content column", async () => {
    setViewportWidth(1280);
    renderAt("/discover/species/a1?view=catalog", true);
    const pane = document.querySelector("[data-page-pane]");
    expect(pane?.textContent).toBe("Seite der Art");
    expect(await screen.findByRole("searchbox")).toBeTruthy();
    expect(pane?.contains(screen.getByRole("searchbox"))).toBe(false);
  });

  it("US-QS-32 a page opened from the suggestions keeps them beside it: the address of a page without ?view= shows the mode the device remembers", async () => {
    setViewportWidth(1280);
    window.localStorage.setItem(DISCOVER_VIEW_KEY, "catalog");
    renderAt("/discover/species/a1", true);
    expect(await screen.findByRole("searchbox")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Katalog" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    cleanup();
    window.localStorage.setItem(DISCOVER_VIEW_KEY, "suggestions");
    renderAt("/discover/species/a1", true);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Vorschläge" }).getAttribute("aria-pressed")).toBe(
        "true",
      ),
    );
    expect(document.querySelector("[data-page-pane]")?.textContent).toBe("Seite der Art");
  });

  it("US-QS-32 a mode that the keeper chooses while the page is open is shown, and the page stays", async () => {
    setViewportWidth(1280);
    renderAt("/discover/species/a1?view=catalog", true);
    await screen.findByRole("searchbox");
    await userEvent.click(screen.getByRole("button", { name: "Vorschläge" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Vorschläge" }).getAttribute("aria-pressed")).toBe(
        "true",
      ),
    );
    expect(screen.getByTestId("address").textContent).toBe("/discover/species/a1?view=suggestions");
    expect(document.querySelector("[data-page-pane]")?.textContent).toBe("Seite der Art");
  });

  it("US-QS-32 without a page the area is as before: no pane for a page", async () => {
    setViewportWidth(1280);
    renderAt("/discover?view=catalog", false);
    await screen.findByRole("searchbox");
    expect(document.querySelector("[data-page-pane]")).toBeNull();
  });

  it("US-QS-32 · DS-52 the frame keeps no room for a layer that is not there yet: a layer is a centred dialog, the list does not move when it comes", async () => {
    setViewportWidth(1280);
    renderAt("/discover?view=catalog&sheet=propose-spaeter", false);
    await screen.findByRole("searchbox");
    expect(document.querySelector("[data-pane-reserve]")).toBeNull();
    expect(document.querySelector("[data-page-pane]")).toBeNull();
  });
});
