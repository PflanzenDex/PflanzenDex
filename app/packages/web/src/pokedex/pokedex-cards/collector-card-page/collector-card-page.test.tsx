// @vitest-environment jsdom
import type { CollectorCard } from "@pflanzendex/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { CollectorCardPage } from "./collector-card-page";
import table from "./collector-card-page.de.json";

const card = (extra: Partial<CollectorCard>): CollectorCard => ({
  number: 1,
  species: "Ficus benjamina",
  state: "caught",
  order: null,
  germanName: "Birkenfeige",
  germanNameFull: "Birkenfeige (Zimmerlinde)",
  summary: "Ein Baum.",
  summaryLanguage: "de",
  genus: "Ficus",
  genusSpeciesCount: 800,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null, threatened: false },
  appRarity: null,
  speciesPoor: false,
  difficulty: 2,
  lightZone: 3,
  imageUrl: null,
  sourceUrl: "https://de.wikipedia.org/wiki/Ficus_benjamina",
  family: null,
  caughtDate: { date: "2026-03-12", source: "caught_at" },
  specimenCount: 1,
  ...extra,
});
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

/** The address of the router, so a test sees where the way back leads. */
function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

function show(species: string, embedded = false) {
  return render(
    <MemoryRouter
      initialEntries={["/collection/cards", `/collection/card/${species}`]}
      initialIndex={1}
    >
      <Routes>
        <Route
          path="/collection/card/:pageId"
          element={<CollectorCardPage api="http://api" token={token} embedded={embedded} />}
        />
        <Route path="*" element={<p>Liste</p>} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  setViewportWidth(360);
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => response(200, { cards: [card({})] })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · US-POK-01 the page of a collector card", () => {
  it("US-QS-32 shows the card as a page: its name is the one h1, the details follow in sections one level below, nothing is a dialog", async () => {
    show("Ficus%20benjamina");
    expect(await screen.findByRole("heading", { level: 1, name: "Birkenfeige" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    // The loader of the request stays a moment after the card is known, so the sections come a little later.
    const sections = (await screen.findAllByRole("heading", { level: 2 })).map(
      (h) => h.textContent,
    );
    expect(sections).toContain("Beschreibung");
  });

  it("US-QS-32 a card without a German name is titled with its scientific name", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(200, { cards: [card({ germanName: null, germanNameFull: null })] }),
      ),
    );
    show("Ficus%20benjamina");
    expect(await screen.findByRole("heading", { level: 1, name: "Ficus benjamina" })).toBeTruthy();
  });

  it("US-QS-32 · SG-TYPE-08 without a German name the scientific title stands in italics (issue 2175)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(200, { cards: [card({ germanName: null, germanNameFull: null })] }),
      ),
    );
    show("Ficus%20benjamina");
    const heading = await screen.findByRole("heading", { level: 1, name: "Ficus benjamina" });
    await screen.findByRole("heading", { level: 2, name: "Beschreibung" });
    expect(heading.querySelector("i")?.textContent).toBe("Ficus benjamina");
  });

  it("US-QS-32 · SG-HEAD-03 beside the list from 1024 px the card name is a level-2 heading and the sections are level 3", async () => {
    show("Ficus%20benjamina", true);
    expect(await screen.findByRole("heading", { level: 2, name: "Birkenfeige" })).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 1 })).toHaveLength(0);
    const sections = (await screen.findAllByRole("heading", { level: 3 })).map(
      (h) => h.textContent,
    );
    expect(sections).toContain("Beschreibung");
  });

  it("US-QS-32 · SG-NAV-05 the header has the way back, named after the collector cards, and it leads to their grid", async () => {
    show("Ficus%20benjamina");
    await screen.findByRole("heading", { level: 1, name: "Birkenfeige" });
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Sammlerkarten" }));
    expect(screen.getByText("Liste")).toBeTruthy();
    expect(screen.getByTestId("where").textContent).toBe("/collection/cards");
  });

  it("US-POK-01 the page shows the whole card above the details: the catch, the light zone and the difficulty", async () => {
    show("Ficus%20benjamina");
    const article = await screen.findByRole("article");
    expect(article.getAttribute("data-species")).toBe("Ficus benjamina");
    expect(article.textContent).toContain("#001");
    expect(article.textContent).toContain("12.03.2026");
    expect(article.textContent).toContain("Lichtzone 3");
    expect(article.textContent).toContain("Mittel");
    expect(screen.queryByRole("button", { name: /^Mehr/ })).toBeNull();
  });

  it("US-QS-32 · SG-NAV-09 while the card loads the title is a word for the page, not the id of the address", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined)),
    );
    show("Ficus%20benjamina");
    expect(screen.getByRole("heading", { level: 1, name: "Karte" })).toBeTruthy();
    expect(screen.queryByText("Ficus benjamina")).toBeNull();
  });

  it("US-QS-32 · SG-NAV-09 · P-10 a species without a card says so, keeps the address and leads back to the grid with a replace", async () => {
    show("Nicht%20da");
    expect(await screen.findByText(table["gone.title"])).toBeTruthy();
    expect(screen.getByText(table["gone.description"])).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Karte" })).toBeTruthy();
    expect(screen.queryByText("Nicht da")).toBeNull();
    expect(screen.getByTestId("where").textContent).toBe("/collection/card/Nicht%20da");
    await userEvent.click(screen.getByRole("link", { name: "Zurück zu Sammlerkarten" }));
    expect(screen.getByTestId("where").textContent).toBe("/collection/cards");
  });

  it("US-QS-32 · P-10 a failing load shows the error with a retry, and the retry shows the card", async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async () =>
        response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } }),
      )
      .mockImplementation(async () => response(200, { cards: [card({})] }));
    vi.stubGlobal("fetch", fetchFn);
    show("Ficus%20benjamina");
    expect((await screen.findByRole("alert")).textContent).toContain("Der Server antwortet nicht.");
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Birkenfeige" })).toBeTruthy(),
    );
  });
});

describe("US-QS-32 · SG-HEAD-02 issue 2962 the collector card in the pane", () => {
  it("US-QS-32 at 1024 px the card has one title and one way back, both in the bar of the pane", async () => {
    setViewportWidth(1024);
    show("Ficus%20benjamina", true);
    const title = await screen.findByRole("heading", { level: 2, name: "Birkenfeige" });
    const bar = document.querySelector("[data-pane-bar]") as HTMLElement;
    expect(bar.contains(title)).toBe(true);
    expect(screen.getAllByRole("heading", { name: "Birkenfeige" })).toHaveLength(1);
    const back = screen.getAllByRole("button", { name: "Zurück zu Sammlerkarten" });
    expect(back).toHaveLength(1);
    expect(bar.contains(back[0] as HTMLElement)).toBe(true);
  });
});

describe("US-POK-01 · US-QS-32 previous and next walk the collector cards (Q-92, issue 1855)", () => {
  const THREE = [
    card({ number: 1, species: "Aloe vera", germanName: null }),
    card({ number: 2 }),
    card({ number: 3, species: "Ficus lyrata", germanName: null }),
  ];
  const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
  const button = (name: string) => screen.getByRole("button", { name });
  const where = () => screen.getByTestId("where").textContent;
  /** A sideways swipe of a finger across the card, from one x to another. */
  function swipe(from: number, to: number, pointerType = "touch") {
    const finger = { pointerId: 1, pointerType, isPrimary: true, clientY: 300 };
    fireEvent.pointerDown(screen.getByRole("article"), { ...finger, clientX: from });
    fireEvent.pointerUp(screen.getByRole("article"), { ...finger, clientX: to });
  }

  beforeEach(() => {
    // jsdom has no scrolling of the window.
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => response(200, { cards: THREE })),
    );
  });

  afterEach(() => {
    vi.mocked(window.scrollTo).mockRestore();
  });

  it("US-QS-32 a new card starts at its top: the window of a page, the region of the pane beside the grid", async () => {
    show("Ficus%20benjamina");
    await heading("Birkenfeige");
    await userEvent.click(button("Nächste Karte"));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "instant" });
    cleanup();
    vi.mocked(window.scrollTo).mockClear();
    setViewportWidth(1024);
    show("Ficus%20benjamina", true);
    await screen.findByRole("heading", { level: 2, name: "Birkenfeige" });
    const region = document.querySelector("[data-pane-body]") as HTMLElement;
    region.scrollTop = 120;
    await userEvent.click(button("Nächste Karte"));
    expect(region.scrollTop).toBe(0);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("US-POK-01 · DS-62 the bar has previous and next card in catalog order, and one Back still returns to the grid", async () => {
    show("Ficus%20benjamina");
    await heading("Birkenfeige");
    await userEvent.click(button("Nächste Karte"));
    expect(await heading("Ficus lyrata")).toBeTruthy();
    expect(where()).toBe("/collection/card/Ficus%20lyrata");
    await userEvent.click(button("Vorherige Karte"));
    await userEvent.click(button("Vorherige Karte"));
    expect(where()).toBe("/collection/card/Aloe%20vera");
    // Each step replaced the entry of the card: one Back leaves the cards for the grid.
    await userEvent.click(button("Zurück zu Sammlerkarten"));
    expect(where()).toBe("/collection/cards");
  });

  it("US-QS-32 at the first and the last card the step that leads nowhere says so and does nothing", async () => {
    show("Aloe%20vera");
    await heading("Aloe vera");
    const previous = button("Vorherige Karte");
    expect(previous.getAttribute("aria-disabled")).toBe("true");
    expect(button("Nächste Karte").getAttribute("aria-disabled")).toBeNull();
    await userEvent.click(previous);
    expect(where()).toBe("/collection/card/Aloe%20vera");
    cleanup();
    show("Ficus%20lyrata");
    await heading("Ficus lyrata");
    expect(button("Nächste Karte").getAttribute("aria-disabled")).toBe("true");
  });

  it("US-QS-32 · US-QS-10 · WCAG 4.1.3 a step says which card shows now", async () => {
    render(
      <AnnouncerProvider>
        <MemoryRouter initialEntries={["/collection/card/Ficus%20benjamina"]}>
          <Routes>
            <Route
              path="/collection/card/:pageId"
              element={<CollectorCardPage api="http://api" token={token} embedded={false} />}
            />
          </Routes>
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    await heading("Birkenfeige");
    await userEvent.click(button("Nächste Karte"));
    expect(document.querySelector('.sr-only[aria-live="polite"]')?.textContent).toBe(
      "Karte 3: Ficus lyrata",
    );
  });

  it("US-QS-32 · SG-TOUCH-03 · WCAG 2.5.1 a sideways swipe is a shortcut for the two buttons", async () => {
    show("Ficus%20benjamina");
    await heading("Birkenfeige");
    swipe(500, 100);
    expect(where()).toBe("/collection/card/Ficus%20lyrata");
    await heading("Ficus lyrata");
    swipe(100, 500);
    expect(where()).toBe("/collection/card/Ficus%20benjamina");
  });

  it("US-QS-32 · SG-TOUCH-03 a swipe from the edge of the window stays the system's, and a mouse drag does nothing", async () => {
    show("Ficus%20benjamina");
    await heading("Birkenfeige");
    swipe(10, 500);
    swipe(window.innerWidth - 10, 100);
    swipe(500, 100, "mouse");
    expect(where()).toBe("/collection/card/Ficus%20benjamina");
  });
});
