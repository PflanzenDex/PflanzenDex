// @vitest-environment jsdom
import type { Suggestion, SuggestionDeck } from "@pflanzendex/core";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useQueryClient } from "@/shared/data";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import table from "../../discover.de.json";
import { SuggestionCardPage } from "./suggestion-card-page";

const suggestion = (species: string, extra: Partial<Suggestion> = {}): Suggestion => ({
  species,
  germanName: null,
  summary: "Ein Text.",
  summaryLanguage: "de",
  family: "Araceae",
  lightZone: 3,
  difficulty: 1,
  imageUrl: null,
  sourceUrl: "https://de.wikipedia.org/wiki/Aloe_vera",
  attributes: {
    lightDescription: null,
    humidity: null,
    minTemperature: null,
    toxicToPets: null,
    growthSize: null,
  },
  reasons: ["Diese Art hast du noch nicht gefangen."],
  exploration: false,
  ...extra,
});
const deck = (...species: string[]): SuggestionDeck => ({
  deck: 1,
  suggestions: species.map((s) => suggestion(s)),
  empty: null,
  zoneFilter: null,
});
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

/** The address of the router, so a test sees where the way back leads. */
function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

/** Puts a deck into the data layer before the page renders, as the deck of "Entdecken" does when the keeper opened the card from it. */
function Cached(props: { key2: readonly unknown[]; value: SuggestionDeck; children: ReactNode }) {
  const client = useQueryClient();
  useState(() => client.setQueryData(props.key2, props.value));
  return props.children;
}

function show(species: string, options: { embedded?: boolean; cached?: ReactNode } = {}) {
  const page = (
    <Routes>
      <Route
        path="/discover/card/:pageId"
        element={
          <SuggestionCardPage api="http://api" token={token} embedded={options.embedded ?? false} />
        }
      />
      <Route path="*" element={<p>Vorschläge</p>} />
    </Routes>
  );
  return render(
    <MemoryRouter
      initialEntries={["/discover?view=suggestions", `/discover/card/${species}`]}
      initialIndex={1}
    >
      {options.cached ?? page}
      <Where />
    </MemoryRouter>,
  );
}

let fetchFn: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  setViewportWidth(360);
  fetchFn = vi.fn<typeof fetch>(async () => response(200, deck("Ficus lyrata", "Aloe vera")));
  vi.stubGlobal("fetch", fetchFn);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · US-ENT-01 the page of a suggestion card ('Mehr')", () => {
  it("US-QS-32 a page opened by its address loads the first deck, and shows the card as a page: the species is the one h1, nothing is a dialog", async () => {
    show("Aloe%20vera");
    expect(await screen.findByRole("heading", { level: 1, name: "Aloe vera" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(String(fetchFn.mock.calls[0]?.[0])).toContain("/discover/suggestions");
    expect(String(fetchFn.mock.calls[0]?.[0])).toContain("deck=1");
    const sections = (await screen.findAllByRole("heading", { level: 2 })).map(
      (h) => h.textContent,
    );
    expect(sections).toContain(table["card.section.description"]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-32 a card of the deck the keeper came from shows at once from the data layer, with no new load", async () => {
    // A deck of another number and with a zone filter counts, whichever deck holds the card.
    show("Hoya%20carnosa", {
      cached: (
        <Cached key2={["discover", 2, 3]} value={deck("Hoya carnosa")}>
          <Routes>
            <Route
              path="/discover/card/:pageId"
              element={<SuggestionCardPage api="http://api" token={token} embedded={false} />}
            />
          </Routes>
        </Cached>
      ),
    });
    expect(await screen.findByRole("heading", { level: 1, name: "Hoya carnosa" })).toBeTruthy();
    expect((await screen.findAllByRole("heading", { level: 2 })).length).toBeGreaterThan(0);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("US-QS-32 · SG-HEAD-03 beside the deck from 1024 px the species is a level-2 heading and the sections are level 3", async () => {
    show("Aloe%20vera", { embedded: true });
    expect(await screen.findByRole("heading", { level: 2, name: "Aloe vera" })).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 1 })).toHaveLength(0);
    const sections = (await screen.findAllByRole("heading", { level: 3 })).map(
      (h) => h.textContent,
    );
    expect(sections).toContain(table["card.section.description"]);
  });

  it("US-QS-32 the header has the way back, named after Entdecken, and it leads to the suggestions", async () => {
    show("Aloe%20vera");
    await screen.findByRole("heading", { level: 1, name: "Aloe vera" });
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Entdecken" }));
    expect(screen.getByText("Vorschläge")).toBeTruthy();
    expect(screen.getByTestId("where").textContent).toBe("/discover?view=suggestions");
  });

  it("US-QS-32 · SG-NAV-09 · P-10 a species in no deck says so, keeps the address and leads back to Entdecken with a replace", async () => {
    show("Nicht%20da");
    expect(await screen.findByText(table["cardPage.gone.title"])).toBeTruthy();
    expect(screen.getByText(table["cardPage.gone.description"])).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Nicht da" })).toBeTruthy();
    expect(screen.getByTestId("where").textContent).toBe("/discover/card/Nicht%20da");
    await userEvent.click(screen.getByRole("link", { name: "Zurück zu Entdecken" }));
    expect(screen.getByTestId("where").textContent).toBe("/discover?view=suggestions");
  });

  it("US-QS-32 · P-10 a failing load shows the error with a retry, and the retry shows the card", async () => {
    fetchFn
      .mockImplementationOnce(async () =>
        response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } }),
      )
      .mockImplementation(async () => response(200, deck("Aloe vera")));
    show("Aloe%20vera");
    expect((await screen.findByRole("alert")).textContent).toContain("Der Server antwortet nicht.");
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Aloe vera" })).toBeTruthy(),
    );
  });
});
