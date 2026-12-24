// @vitest-environment jsdom
import type { Suggestion, SuggestionPage } from "@pflanzendex/core";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountIdProvider, todayLocal, useQueryClient } from "@/shared/data";
import { saveDeckCards } from "@/shared/platform/browser/deck-position";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import table from "../../discover.de.json";
import { stackKey } from "../../stack/stack-cache";
import { createStackStore, type StackIo } from "../../stack/stack-store";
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
const answer = (...species: string[]): SuggestionPage => ({
  suggestions: species.map((s) => suggestion(s)),
  empty: null,
  zoneFilter: null,
  more: false,
});
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

/** The address of the router, so a test sees where the way back leads. */
function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

/** Puts a stack into the data layer before the page renders, as "Entdecken" does when the keeper opened the card from it. */
function Held(props: { species: string; children: ReactNode }) {
  const client = useQueryClient();
  useState(() =>
    client.setQueryData(
      stackKey(undefined, 3),
      createStackStore([suggestion(props.species)], {} as StackIo),
    ),
  );
  return props.children;
}

const cardRoute = (embedded: boolean) => (
  <Route
    path="/discover/card/:pageId"
    element={<SuggestionCardPage api="http://api" token={token} embedded={embedded} />}
  />
);

function show(species: string, options: { embedded?: boolean; cached?: ReactNode } = {}) {
  const page = (
    <Routes>
      {cardRoute(options.embedded ?? false)}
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
  fetchFn = vi.fn<typeof fetch>(async () => response(200, answer("Ficus lyrata", "Aloe vera")));
  vi.stubGlobal("fetch", fetchFn);
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · US-ENT-01 the page of a suggestion card ('Mehr')", () => {
  it("US-QS-32 · US-ENT-12 a page opened by its address reads the suggestions, and shows the card as a page: the species is the one h1, nothing is a dialog", async () => {
    show("Aloe%20vera");
    expect(await screen.findByRole("heading", { level: 1, name: "Aloe vera" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(String(fetchFn.mock.calls[0]?.[0])).toContain("/discover/suggestions");
    expect(String(fetchFn.mock.calls[0]?.[0])).toContain("limit=10");
    expect(String(fetchFn.mock.calls[0]?.[0])).not.toContain("deck=");
    const sections = (await screen.findAllByRole("heading", { level: 2 })).map(
      (h) => h.textContent,
    );
    expect(sections).toContain(table["card.section.description"]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-32 · US-ENT-12 a card of the stack the keeper came from shows at once, with no new read", async () => {
    // A stack with a zone filter counts too.
    show("Hoya%20carnosa", {
      cached: (
        <Held species="Hoya carnosa">
          <Routes>{cardRoute(false)}</Routes>
        </Held>
      ),
    });
    expect(await screen.findByRole("heading", { level: 1, name: "Hoya carnosa" })).toBeTruthy();
    expect((await screen.findAllByRole("heading", { level: 2 })).length).toBeGreaterThan(0);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("US-QS-32 · US-ENT-12 after a reload the card kept on this device shows with no read", async () => {
    saveDeckCards("acc-1", todayLocal(), [suggestion("Hoya carnosa")]);
    show("Hoya%20carnosa", {
      cached: (
        <AccountIdProvider account="acc-1">
          <Routes>{cardRoute(false)}</Routes>
        </AccountIdProvider>
      ),
    });
    expect(await screen.findByRole("heading", { level: 1, name: "Hoya carnosa" })).toBeTruthy();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("US-QS-32 · SG-HEAD-03 beside the stack from 1024 px the species is a level-2 heading and the sections are level 3", async () => {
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

  it("US-QS-32 · SG-NAV-09 while the card loads the title is a word for the page, not the id of the address", () => {
    fetchFn.mockImplementation(() => new Promise<Response>(() => undefined));
    show("Aloe%20vera");
    expect(screen.getByRole("heading", { level: 1, name: "Karte" })).toBeTruthy();
    expect(screen.queryByText("Aloe vera")).toBeNull();
  });

  it("US-QS-32 · SG-NAV-09 · P-10 a species in no stack says so, keeps the address and leads back to Entdecken with a replace", async () => {
    show("Nicht%20da");
    expect(await screen.findByText(table["cardPage.gone.title"])).toBeTruthy();
    expect(screen.getByText(table["cardPage.gone.description"])).toBeTruthy();
    // The title is a word for the page, never the id of the address (SG-NAV-09, issue 3240).
    expect(screen.getByRole("heading", { level: 1, name: "Karte" })).toBeTruthy();
    expect(screen.queryByText("Nicht da")).toBeNull();
    expect(screen.getByTestId("where").textContent).toBe("/discover/card/Nicht%20da");
    await userEvent.click(screen.getByRole("link", { name: "Zurück zu Entdecken" }));
    expect(screen.getByTestId("where").textContent).toBe("/discover?view=suggestions");
  });

  it("US-QS-32 · P-10 a failing load shows the error with a retry, and the retry shows the card", async () => {
    fetchFn
      .mockImplementationOnce(async () =>
        response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } }),
      )
      .mockImplementation(async () => response(200, answer("Aloe vera")));
    show("Aloe%20vera");
    expect((await screen.findByRole("alert")).textContent).toContain("Der Server antwortet nicht.");
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Aloe vera" })).toBeTruthy(),
    );
  });
});

describe("US-QS-32 · SG-HEAD-02 issue 2962 the suggestion card in the pane", () => {
  it("US-QS-32 at 1024 px the card has one title and one way back, both in the bar of the pane", async () => {
    setViewportWidth(1024);
    show("Aloe%20vera", { embedded: true });
    const title = await screen.findByRole("heading", { level: 2, name: "Aloe vera" });
    const bar = document.querySelector("[data-pane-bar]") as HTMLElement;
    expect(bar.contains(title)).toBe(true);
    expect(screen.getAllByRole("heading", { name: "Aloe vera" })).toHaveLength(1);
    const back = screen.getAllByRole("button", { name: "Zurück zu Entdecken" });
    expect(back).toHaveLength(1);
    expect(bar.contains(back[0] as HTMLElement)).toBe(true);
  });
});

describe("US-QS-32 · SG-TYPE-08 the name on the suggestion card page (issue 2175)", () => {
  const withGermanName = (germanName: string | null) =>
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(200, { ...answer(), suggestions: [suggestion("Aloe vera", { germanName })] }),
      ),
    );

  it("US-QS-32 · SG-TYPE-08 the German name titles the page, and the scientific name stands once in italics below", async () => {
    withGermanName("Echte Aloe");
    show("Aloe%20vera");
    expect(await screen.findByRole("heading", { level: 1, name: "Echte Aloe" })).toBeTruthy();
    const scientific = await screen.findByText("Aloe vera");
    expect(scientific.classList.contains("italic")).toBe(true);
  });

  it("US-QS-32 · SG-TYPE-08 without a German name the scientific name is the title, in italics, and is not repeated", async () => {
    withGermanName(null);
    show("Aloe%20vera");
    const heading = await screen.findByRole("heading", { level: 1, name: "Aloe vera" });
    await screen.findByText("Ein Text.");
    expect(heading.querySelector("i")?.textContent).toBe("Aloe vera");
    expect(screen.getAllByText("Aloe vera")).toHaveLength(1);
  });
});
