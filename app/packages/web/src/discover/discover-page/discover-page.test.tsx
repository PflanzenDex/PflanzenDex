// @vitest-environment jsdom
import { ERROR_TEXTS } from "@pflanzendex/core";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLocation } from "react-router";
import { renderInRouter as render } from "@/shared/testing/render-in-router/render-in-router";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { forgetDeckPlace } from "../deck-view/deck-memory";
import { DiscoverPage } from "./discover-page";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const attributes = { humidity: null, minTemperature: null, toxicToPets: null, growthSize: null };
const suggestion = (species: string, extra: Record<string, unknown> = {}) => ({
  species,
  germanName: "Schusterpalme",
  summary: "Eine robuste Zimmerpflanze.",
  family: "Asparagaceae",
  lightZone: 3,
  difficulty: 2,
  imageUrl: "https://upload.example/aspidistra.jpg",
  sourceUrl: "https://de.wikipedia.org/wiki/Aspidistra",
  attributes,
  reasons: [
    "Diese Art hast du noch nicht gefangen.",
    "Neue Familie: Asparagaceae fehlt dir noch im Pokédex.",
  ],
  ...extra,
});
const deckOf = (...suggestions: unknown[]) => ({
  deck: 1,
  suggestions,
  empty: null,
  zoneFilter: null,
});
const nothing = {
  deck: 1,
  suggestions: [],
  zoneFilter: null,
  empty: {
    reason: "all_decided",
    text: "Keine neuen Vorschläge: Du besitzt alle Arten des Katalogs oder hast dich schon entschieden.",
    nextAction: "Schlage eine neue Art für den Katalog vor.",
  },
};

function fakeServer(
  answer: (deck: number) => Promise<Response>,
  decision: (body: { species: string; decision: string }) => Promise<Response> = async (b) =>
    response(200, { decision: b.decision, saved: true }),
  undo: (body: { species: string }) => Promise<Response> = async () =>
    response(200, { undone: true }),
) {
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const u = new URL(String(url));
    if (u.pathname === "/discover/decisions/undo")
      return undo(JSON.parse(String(init?.body)) as { species: string });
    if (u.pathname === "/discover/decisions")
      return decision(JSON.parse(String(init?.body)) as { species: string; decision: string });
    return u.pathname === "/discover/suggestions"
      ? answer(Number(u.searchParams.get("deck")))
      : response(404, {});
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}
const token = async () => "tok";
const card = () => screen.findByRole("article");

/** The address of the router, so a test sees where "Mehr" leads (US-QS-32). */
function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

/** Cards are 300 px wide in jsdom (no layout): the threshold is 120 px (starting value, assumption). */
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 300,
  });
});

afterEach(() => {
  cleanup();
  setViewportWidth(1024);
  forgetDeckPlace("default");
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

describe("US-ENT-01 suggestions as a card", () => {
  it("US-ENT-01 · US-QS-32 shows one card with the name, the picture with its credit and the two facts; the rest is on the page of Mehr", async () => {
    fakeServer(async () =>
      response(200, deckOf(suggestion("Aspidistra elatior"), suggestion("Ficus lyrata"))),
    );
    setViewportWidth(360);
    render(
      <>
        <DiscoverPage api="http://api" token={token} />
        <Where />
      </>,
      { url: "/discover?view=suggestions" },
    );
    const c = within(await card());
    expect(c.getByRole("heading", { name: "Aspidistra elatior" })).toBeTruthy();
    expect(c.getByText("Schusterpalme")).toBeTruthy();
    expect(c.getByText("Lichtzone 3")).toBeTruthy();
    expect(c.getByText("Mittel")).toBeTruthy();
    expect(c.getByRole("link", { name: "Bild: Wikipedia (CC BY-SA)" }).getAttribute("href")).toBe(
      "https://de.wikipedia.org/wiki/Aspidistra",
    );
    expect(c.getAllByRole("listitem")).toHaveLength(2);
    expect(c.getByRole("img").getAttribute("alt")).toBe("Bild von Aspidistra elatior");
    expect(c.queryByText("Eine robuste Zimmerpflanze.")).toBeNull();
    expect(screen.getByText("Karte 1 von 2")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/%|Match/);
    // The text, the attributes and the reasons are on the page that Mehr pushes (US-QS-32), no sheet.
    await userEvent.click(c.getByRole("button", { name: "Mehr: Aspidistra elatior" }));
    expect(screen.getByTestId("where").textContent).toBe("/discover/card/Aspidistra%20elatior");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-ENT-01 reads every unknown value as unbekannt, never a number", async () => {
    fakeServer(async () =>
      response(
        200,
        deckOf(
          suggestion("Aloe vera", {
            germanName: null,
            summary: null,
            lightZone: null,
            difficulty: null,
            imageUrl: null,
            sourceUrl: null,
          }),
        ),
      ),
    );
    render(<DiscoverPage api="http://api" token={token} />);
    const c = within(await card());
    expect(c.getByText("Deutscher Name unbekannt")).toBeTruthy();
    expect(c.getByText("Lichtzone unbekannt")).toBeTruthy();
    expect(c.getByText("Schwierigkeit unbekannt")).toBeTruthy();
    expect(c.queryByRole("link")).toBeNull();
  });

  it("US-ENT-01 offers Wünschen, and below it Kein Interesse and Später, as buttons and moves to the next card", async () => {
    fakeServer(async () =>
      response(200, deckOf(suggestion("Aspidistra elatior"), suggestion("Ficus lyrata"))),
    );
    const user = userEvent.setup();
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Mehr",
      "Wünschen",
      "Kein Interesse",
      "Später",
    ]);
    await user.click(screen.getByRole("button", { name: "Später" }));
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    expect(screen.getByText("Karte 2 von 2")).toBeTruthy();
  });

  it("US-ENT-01 a swipe to the left or right decides like the buttons", async () => {
    fakeServer(async () =>
      response(
        200,
        deckOf(
          suggestion("Aspidistra elatior"),
          suggestion("Ficus lyrata"),
          suggestion("Aloe vera"),
        ),
      ),
    );
    render(<DiscoverPage api="http://api" token={token} />);
    const swipe = (el: HTMLElement, from: number, to: number) => {
      fireEvent.pointerDown(el, { clientX: from, clientY: 100 });
      fireEvent.pointerUp(el, { clientX: to, clientY: 105 });
    };
    swipe(await card(), 200, 60);
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    swipe(await card(), 60, 200);
    expect(await screen.findByRole("heading", { name: "Aloe vera" })).toBeTruthy();
    swipe(await card(), 100, 120);
    expect(await screen.findByRole("heading", { name: "Aloe vera" })).toBeTruthy();
  });

  it("US-ENT-01 after the last card says Für heute durch with the number of new wishes and offers Neuer Stapel", async () => {
    const fetchFn = fakeServer(async (deck) =>
      response(200, deck === 1 ? deckOf(suggestion("Aspidistra elatior")) : { ...nothing, deck }),
    );
    const user = userEvent.setup();
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    await user.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(await screen.findByRole("heading", { name: "Für heute durch" })).toBeTruthy();
    expect(screen.getByText(/1 neu auf der Wunschliste\./)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Neuer Stapel" }));
    expect(await screen.findByText(/Keine neuen Vorschläge/)).toBeTruthy();
    expect(
      fetchFn.mock.calls
        .map(([u]) => new URL(String(u)))
        .filter((u) => u.pathname === "/discover/suggestions")
        .map((u) => u.searchParams.get("deck")),
    ).toEqual(["1", "2"]);
  });

  it("US-ENT-01 · F-0240 without candidates says why and offers to propose a species, at the form (not the list)", async () => {
    fakeServer(async () => response(200, nothing));
    render(<DiscoverPage api="http://api" token={token} />);
    expect(
      await screen.findByText(
        /Du besitzt alle Arten des Katalogs oder hast dich schon entschieden/,
      ),
    ).toBeTruthy();
    expect(screen.getByText("Schlage eine neue Art für den Katalog vor.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Art vorschlagen" }).getAttribute("href")).toBe(
      "/discover?view=catalog&sheet=propose",
    );
  });

  it("US-ENT-01 a failing server shows the error with a retry, not an empty deck (P-10)", async () => {
    fakeServer(async () =>
      response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } }),
    );
    render(<DiscoverPage api="http://api" token={token} />);
    expect(await screen.findByText(/Der Server antwortet nicht/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Erneut versuchen/ })).toBeTruthy();
  });
});

describe("US-QS-14 focus follows the view (SC 2.4.3)", () => {
  it("US-QS-14 after the last decision the focus is on the end-state heading, after Neuer Stapel on the next card title", async () => {
    fakeServer(async (deck) =>
      response(
        200,
        deck === 1
          ? deckOf(suggestion("Aspidistra elatior"))
          : deckOf(suggestion("Ficus lyrata"), suggestion("Aloe vera")),
      ),
    );
    const user = userEvent.setup();
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    await user.click(screen.getByRole("button", { name: "Wünschen" }));
    const end = await screen.findByRole("heading", { name: /Für heute durch/ });
    expect(document.activeElement).toBe(end);
    await user.click(screen.getByRole("button", { name: "Neuer Stapel" }));
    const title = await screen.findByRole("heading", { name: "Ficus lyrata" });
    expect(document.activeElement).toBe(title);
    await user.click(screen.getByRole("button", { name: "Später" }));
    const next = await screen.findByRole("heading", { name: "Aloe vera" });
    await waitFor(() => expect(document.activeElement).toBe(next));
  });

  it("US-QS-14 after Neuer Stapel into an empty last deck the focus is on that heading", async () => {
    fakeServer(async (deck) =>
      response(200, deck === 1 ? deckOf(suggestion("Aspidistra elatior")) : { ...nothing, deck }),
    );
    const user = userEvent.setup();
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    await user.click(screen.getByRole("button", { name: "Kein Interesse" }));
    await user.click(await screen.findByRole("button", { name: "Neuer Stapel" }));
    const heading = await screen.findByRole("heading", { name: /Keine neuen Vorschläge/ });
    expect(document.activeElement).toBe(heading);
  });

  it("US-QS-14 the end-state heading takes the focus in the commit that shows it, so no read sees the focus on the body", async () => {
    fakeServer(async (deck) =>
      response(
        200,
        deck === 1
          ? deckOf(suggestion("Aspidistra elatior"))
          : deckOf(suggestion("Ficus lyrata"), suggestion("Aloe vera")),
      ),
    );
    const user = userEvent.setup();
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    // The focus at the moment the heading enters the DOM, read before any wait of the test can let React's effects run.
    let focusWhenShown: Element | null | undefined;
    const observer = new MutationObserver(() => {
      if (focusWhenShown !== undefined) return;
      const shown = Array.from(document.querySelectorAll("h2")).find((h) =>
        /Für heute durch/.test(h.textContent ?? ""),
      );
      if (shown) focusWhenShown = document.activeElement;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    try {
      await user.click(screen.getByRole("button", { name: "Wünschen" }));
      const end = await screen.findByRole("heading", { name: /Für heute durch/ });
      expect(focusWhenShown).toBe(end);
    } finally {
      observer.disconnect();
    }
  });
});

describe("US-ENT-04 decisions are saved", () => {
  const two = () => deckOf(suggestion("Aspidistra elatior"), suggestion("Ficus lyrata"));
  const posts = (fetchFn: ReturnType<typeof fakeServer>) =>
    fetchFn.mock.calls
      .filter(([u]) => new URL(String(u)).pathname === "/discover/decisions")
      .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);

  it("US-QS-32 the deck names its decisions in object-free words: Wünschen, Kein Interesse, Später; no button reads Ja or Nein", async () => {
    fakeServer(async () => response(200, deckOf(suggestion("Ficus lyrata"))));
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    expect(screen.getByRole("button", { name: "Wünschen" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Kein Interesse" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Später" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^(Ja|Nein)$/ })).toBeNull();
    expect(
      screen.getByText(
        "„Wünschen“ legt die Art auf die Wunschliste, „Kein Interesse“ verwirft sie dort, „Später“ speichert nichts.",
      ),
    ).toBeTruthy();
  });

  it("US-ENT-04 Wünschen and Kein Interesse write the decision at once and move on; Später writes nothing", async () => {
    const fetchFn = fakeServer(async () =>
      response(
        200,
        deckOf(
          suggestion("Aspidistra elatior"),
          suggestion("Ficus lyrata"),
          suggestion("Aloe vera"),
        ),
      ),
    );
    const user = userEvent.setup();
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    await user.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Kein Interesse" }));
    expect(await screen.findByRole("heading", { name: "Aloe vera" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Später" }));
    expect(posts(fetchFn)).toEqual([
      expect.objectContaining({ species: "Aspidistra elatior", decision: "yes" }),
      expect.objectContaining({ species: "Ficus lyrata", decision: "no" }),
    ]);
    expect(await screen.findByRole("heading", { name: "Für heute durch" })).toBeTruthy();
    expect(screen.getByText(/1 neu auf der Wunschliste\./)).toBeTruthy();
  });

  it("US-ENT-04 a swipe to the right decides Wünschen, a swipe to the left Kein Interesse", async () => {
    const fetchFn = fakeServer(async () => response(200, two()));
    render(<DiscoverPage api="http://api" token={token} />);
    const swipe = (el: HTMLElement, from: number, to: number) => {
      fireEvent.pointerDown(el, { clientX: from, clientY: 100 });
      fireEvent.pointerUp(el, { clientX: to, clientY: 105 });
    };
    swipe(await card(), 60, 200);
    await screen.findByRole("heading", { name: "Ficus lyrata" });
    swipe(await card(), 200, 60);
    await screen.findByText(/Für heute durch/);
    expect(posts(fetchFn).map((b) => b.decision)).toEqual(["yes", "no"]);
  });

  it("US-ENT-04 a refused write keeps the card, shows the error and loses nothing (P-10)", async () => {
    fakeServer(
      async () => response(200, two()),
      async () =>
        response(409, {
          error: {
            code: "discover.not_suggested",
            text: "Diese Art wird dir gerade nicht vorgeschlagen.",
          },
        }),
    );
    const user = userEvent.setup();
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    await user.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Karte 1 von 2")).toBeTruthy();
    expect(screen.queryByText(/Für heute durch/)).toBeNull();
  });
});

describe("US-ENT-07 Discover for a zone", () => {
  it("US-ENT-07 asks the server for the zone and shows which zone the deck is for", async () => {
    const fetchFn = fakeServer(async () =>
      response(200, {
        ...deckOf(suggestion("Aspidistra elatior")),
        zoneFilter: { zone: 3, name: "Lampe 3", available: 5, shortfall: null },
      }),
    );
    render(<DiscoverPage api="http://api" token={token} zone={3} />);
    await card();
    expect(screen.getByText("Vorschläge für Lampe 3")).toBeTruthy();
    expect(String(fetchFn.mock.calls[0]?.[0])).toContain("zone=3");
  });

  it("US-ENT-07 without a zone the request carries no zone", async () => {
    const fetchFn = fakeServer(async () => response(200, deckOf(suggestion("Aspidistra elatior"))));
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    expect(String(fetchFn.mock.calls[0]?.[0])).not.toContain("zone=");
  });
});

describe("US-ENT-01 the card flies off for a decision, the keyboard decides without a pointer", () => {
  const two = () => deckOf(suggestion("Aspidistra elatior"), suggestion("Ficus lyrata"));
  const posts = (fetchFn: ReturnType<typeof fakeServer>) =>
    fetchFn.mock.calls
      .filter(([u]) => new URL(String(u)).pathname === "/discover/decisions")
      .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);
  const drag = (el: HTMLElement, from: [number, number], to: [number, number]) => {
    fireEvent.pointerDown(el, { clientX: from[0], clientY: from[1] });
    fireEvent.pointerMove(el, { clientX: to[0], clientY: to[1] });
    fireEvent.pointerUp(el, { clientX: to[0], clientY: to[1] });
  };

  it("US-ENT-01 a swipe up or down is Später: the card leaves and nothing is written", async () => {
    const fetchFn = fakeServer(async () => response(200, two()));
    render(<DiscoverPage api="http://api" token={token} />);
    drag(await card(), [100, 300], [100, 120]);
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    expect(posts(fetchFn)).toEqual([]);
  });

  it("US-ENT-01 the keyboard decides without a pointer: Enter on Wünschen writes Yes and the card leaves", async () => {
    const fetchFn = fakeServer(async () => response(200, two()));
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    screen.getByRole("button", { name: "Wünschen" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    expect(posts(fetchFn).map((b) => b.decision)).toEqual(["yes"]);
  });

  it("NFR-13 with reduced motion a swipe still writes the decision and moves on", async () => {
    const before = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      const fetchFn = fakeServer(async () => response(200, two()));
      render(<DiscoverPage api="http://api" token={token} />);
      drag(await card(), [60, 100], [200, 100]);
      expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
      expect(posts(fetchFn).map((b) => b.decision)).toEqual(["yes"]);
    } finally {
      window.matchMedia = before;
    }
  });
});

describe("US-ENT-04 Rückgängig takes the last decision back", () => {
  const two = () => deckOf(suggestion("Aspidistra elatior"), suggestion("Ficus lyrata"));
  const undoPosts = (fetchFn: ReturnType<typeof fakeServer>) =>
    fetchFn.mock.calls
      .filter(([u]) => new URL(String(u)).pathname === "/discover/decisions/undo")
      .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);
  const back = () => screen.findByRole("button", { name: "Rückgängig" });

  it("US-ENT-04 Rückgängig takes the Wünschen back on the server and the card returns to the front", async () => {
    const fetchFn = fakeServer(async () => response(200, two()));
    const user = userEvent.setup();
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    expect(screen.queryByRole("button", { name: "Rückgängig" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    await user.click(await back());
    expect(await screen.findByRole("heading", { name: "Aspidistra elatior" })).toBeTruthy();
    expect(undoPosts(fetchFn)).toEqual([
      expect.objectContaining({ species: "Aspidistra elatior" }),
    ]);
    expect(screen.getByText("Karte 1 von 2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Rückgängig" })).toBeNull();
  });

  it("US-ENT-04 on the end view Rückgängig takes the last Wünschen back and the count of new wishes goes down", async () => {
    fakeServer(async () => response(200, deckOf(suggestion("Aspidistra elatior"))));
    const user = userEvent.setup();
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    await user.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(await screen.findByRole("heading", { name: "Für heute durch" })).toBeTruthy();
    expect(screen.getByText(/1 neu auf der Wunschliste\./)).toBeTruthy();
    await user.click(await back());
    expect(await screen.findByRole("heading", { name: "Aspidistra elatior" })).toBeTruthy();
    expect(screen.queryByText(/Für heute durch/)).toBeNull();
  });

  it("US-ENT-04 only the last decision can be taken back: after a Später the button is gone", async () => {
    fakeServer(async () => response(200, two()));
    const user = userEvent.setup();
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    await user.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Später" }));
    expect(await screen.findByRole("heading", { name: "Für heute durch" })).toBeTruthy();
    expect(screen.getByText(/1 neu auf der Wunschliste\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Rückgängig" })).toBeNull();
  });

  it("US-ENT-04 a refused undo keeps the card and the line, and shows the reason with the next step (P-10)", async () => {
    const fetchFn = fakeServer(
      async () => response(200, two()),
      undefined,
      async () =>
        response(409, { error: { code: "discover.undo_changed", text: "ignored server text" } }),
    );
    const user = userEvent.setup();
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    await user.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    await user.click(await back());
    expect((await screen.findByRole("alert")).textContent).toBe(
      ERROR_TEXTS["discover.undo_changed"],
    );
    expect(screen.getByText("Karte 2 von 2")).toBeTruthy();
    // Only a success ends the result line: after a refusal the keeper can try again within the 8 s.
    expect(screen.queryByRole("button", { name: "Rückgängig" })).not.toBeNull();
    expect(undoPosts(fetchFn)).toHaveLength(1);
  });

  it("US-ENT-04 Rückgängig is reachable by keyboard, and the focus goes to the card it brings back (NFR-13, SC 2.4.3)", async () => {
    fakeServer(async () => response(200, two()));
    const user = userEvent.setup();
    render(<DiscoverPage api="http://api" token={token} />);
    await card();
    await user.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    const button = await back();
    button.focus();
    await user.keyboard("{Enter}");
    const title = await screen.findByRole("heading", { name: "Aspidistra elatior" });
    expect(document.activeElement).toBe(title);
  });

  it("US-ENT-01 the next card is shown underneath, and no id occurs twice on the page", async () => {
    fakeServer(async () => response(200, two()));
    const { container } = render(<DiscoverPage api="http://api" token={token} />);
    await card();
    expect(container.querySelector(".inset-0[aria-hidden='true']")?.textContent).toContain(
      "Ficus lyrata",
    );
    const ids = Array.from(container.querySelectorAll("[id]"), (e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
