// @vitest-environment jsdom
import type { CollectorCard } from "@pflanzendex/core";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { CollectorCards } from "../collector-cards/collector-cards";
import { CollectorCardPage } from "./collector-card-page";

const card = (number: number, species: string): CollectorCard => ({
  number,
  species,
  state: "missing",
  order: null,
  germanName: null,
  germanNameFull: null,
  summary: null,
  summaryLanguage: null,
  genus: "Ficus",
  genusSpeciesCount: null,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null, threatened: false },
  appRarity: null,
  speciesPoor: false,
  difficulty: null,
  lightZone: null,
  imageUrl: null,
  sourceUrl: null,
  family: null,
  caughtDate: null,
  specimenCount: 0,
});
const CARDS = [card(1, "Ficus benjamina"), card(2, "Ficus lyrata"), card(3, "Ficus elastica")];
const token = async () => "tok";

beforeEach(() => {
  setViewportWidth(360);
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ cards: CARDS }))),
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("US-QS-32 · SG-NAV-05 back from the cards stepped through", () => {
  it("US-QS-32 one Back returns to the grid with the focus on the tile of the card open last", async () => {
    render(
      <MemoryRouter initialEntries={["/collection/cards"]}>
        <AnnouncerProvider>
          <main id="inhalt">
            <RouteFocus titleOf={() => "Sammlerkarten"} />
            <Routes>
              <Route
                path="/collection/cards"
                element={<CollectorCards api="http://api" token={token} />}
              />
              <Route
                path="/collection/card/:pageId"
                element={<CollectorCardPage api="http://api" token={token} embedded={false} />}
              />
            </Routes>
          </main>
        </AnnouncerProvider>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole("link", { name: /Ficus benjamina/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Nächste Karte" }));
    await userEvent.click(screen.getByRole("button", { name: "Nächste Karte" }));
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Sammlerkarten" }));
    const last = await screen.findByRole("link", { name: /Ficus elastica/ });
    await waitFor(() => expect(document.activeElement).toBe(last));
  });
});
