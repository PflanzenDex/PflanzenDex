// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { renderInRouter } from "@/shared/testing/render-in-router/render-in-router";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { forgetDeckPlace } from "../deck-view/deck-memory";
import { DiscoverPage } from "./discover-page";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const suggestion = (species: string) => ({
  species,
  germanName: null,
  summary: "Ein Text.",
  summaryLanguage: "de",
  family: null,
  lightZone: 3,
  difficulty: 2,
  imageUrl: null,
  sourceUrl: null,
  attributes: { humidity: null, minTemperature: null, toxicToPets: null, growthSize: null },
  reasons: ["Diese Art hast du noch nicht gefangen."],
  exploration: false,
});
const DECK = {
  deck: 1,
  suggestions: [suggestion("Ficus lyrata"), suggestion("Aloe vera"), suggestion("Hoya carnosa")],
  empty: null,
  zoneFilter: null,
};
const token = async () => "tok";

/** The deck, and the page of a card at its own address with a Back that steps one entry back, as the chevron of the page does. */
function CardPageStub() {
  const navigate = useNavigate();
  return (
    <main>
      <h1>Karte</h1>
      <button type="button" onClick={() => void navigate(-1)}>
        Zurück
      </button>
    </main>
  );
}

function Harness() {
  return (
    <AnnouncerProvider>
      <RouteFocus titleOf={(pathname) => pathname} />
      <Routes>
        <Route path="/discover" element={<DiscoverPage api="http://api" token={token} />} />
        <Route path="/discover/card/:id" element={<CardPageStub />} />
      </Routes>
    </AnnouncerProvider>
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const u = new URL(String(url));
      if (u.pathname === "/discover/decisions")
        return response(200, { decision: "no", saved: true });
      return u.pathname === "/discover/suggestions" ? response(200, DECK) : response(404, {});
    }),
  );
  // Below 1024 px the page of a card replaces the deck, so the deck unmounts and must find its card again.
  setViewportWidth(360);
});

afterEach(() => {
  cleanup();
  setViewportWidth(1024);
  forgetDeckPlace("default");
  vi.unstubAllGlobals();
});

describe("US-QS-32 the deck returns to the card whose page was opened (HIG object details, SG-NAV-08)", () => {
  it("US-QS-32 Back from the page of a card shows the same card in the deck, and the focus is on its 'Mehr' button", async () => {
    renderInRouter(<Harness />, { url: "/discover?view=suggestions" });
    await screen.findByRole("heading", { name: "Ficus lyrata" });
    await userEvent.click(screen.getByRole("button", { name: "Kein Interesse" }));
    expect(await screen.findByRole("heading", { name: "Aloe vera" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Mehr: Aloe vera" }));
    // The page replaces the deck below 1024 px.
    expect(await screen.findByRole("heading", { name: "Karte", level: 1 })).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    expect(await screen.findByRole("heading", { name: "Aloe vera" })).toBeTruthy();
    expect(screen.getByText("Karte 2 von 3")).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mehr: Aloe vera" })),
    );
  });

  it("US-QS-32 a visit that starts anew shows the first card: the place is read once", async () => {
    const first = renderInRouter(<Harness />, { url: "/discover?view=suggestions" });
    await screen.findByRole("heading", { name: "Ficus lyrata" });
    await userEvent.click(screen.getByRole("button", { name: "Kein Interesse" }));
    await userEvent.click(await screen.findByRole("button", { name: "Mehr: Aloe vera" }));
    await userEvent.click(await screen.findByRole("button", { name: "Zurück" }));
    await screen.findByText("Karte 2 von 3");
    first.unmount();
    // A new entry, as a tap on the tab makes it: the deck starts at the first card.
    renderInRouter(<Harness />, { url: "/discover?view=suggestions" });
    expect(await screen.findByText("Karte 1 von 3")).toBeTruthy();
  });
});
