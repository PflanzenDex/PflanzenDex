// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { renderInRouter } from "@/shared/testing/render-in-router/render-in-router";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { API, stackServer, suggestion, token } from "../stack/stack-server.test-helpers";
import { DiscoverPage } from "./discover-page";

const cards = () => ["Ficus lyrata", "Aloe vera", "Hoya carnosa"].map((s) => suggestion(s));

/** The stack, and the page of a card at its own address with a Back that steps one entry back, as the chevron of the page does. */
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
        <Route path="/discover" element={<DiscoverPage api={API} token={token} />} />
        <Route path="/discover/card/:id" element={<CardPageStub />} />
      </Routes>
    </AnnouncerProvider>
  );
}

beforeEach(() => {
  stackServer(cards());
  // Below 1024 px the page of a card replaces the stack, so the stack unmounts and must show its card again.
  setViewportWidth(360);
});

afterEach(() => {
  cleanup();
  setViewportWidth(1024);
  vi.unstubAllGlobals();
});

describe("US-QS-32 the stack shows the card whose page was opened again (HIG object details, SG-NAV-08)", () => {
  it("US-QS-32 · US-ENT-12 Back from the page of a card shows the same card in the stack, and the focus is on its 'Mehr' button", async () => {
    renderInRouter(<Harness />, { url: "/discover?view=suggestions" });
    await screen.findByRole("heading", { name: "Ficus lyrata" });
    await userEvent.click(screen.getByRole("button", { name: "Kein Interesse" }));
    expect(await screen.findByRole("heading", { name: "Aloe vera" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Mehr: Aloe vera" }));
    // The page replaces the stack below 1024 px.
    expect(await screen.findByRole("heading", { name: "Karte", level: 1 })).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    expect(await screen.findByRole("heading", { name: "Aloe vera" })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mehr: Aloe vera" })),
    );
  });
});
