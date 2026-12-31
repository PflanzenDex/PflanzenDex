// @vitest-environment jsdom
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { swipeSideways } from "@/shared/patterns/elements/side-swipe/side-swipe.test-helpers";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate, type InitialEntry } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FeaturesProvider, type FeatureStates } from "@/shared/data";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { DECK_POSITION_KEY } from "@/shared/platform/browser/deck-position";
import { DiscoverArea } from "./discover-area";
import { DISCOVER_VIEW_KEY } from "./discover-view";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const empty = {
  suggestions: [],
  more: false,
  zoneFilter: null,
  empty: {
    reason: "all_decided",
    text: "Keine neuen Vorschläge.",
    nextAction: "Schlage eine Art vor.",
  },
};

function stubServer(suggestions: unknown = empty) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/discover/suggestions") return response(200, suggestions);
      if (path === "/species") return response(200, { species: [] });
      return response(200, {});
    }),
  );
}

function Probe() {
  const l = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="address">{l.pathname + l.search}</p>
      <button type="button" onClick={() => navigate(-1)}>
        system back
      </button>
    </>
  );
}

const renderAt = (
  path: InitialEntry,
  features?: FeatureStates,
  account?: string,
  before: InitialEntry[] = [],
) =>
  render(
    <FeaturesProvider features={features}>
      <MemoryRouter initialEntries={[...before, path]} initialIndex={before.length}>
        <AnnouncerProvider>
          <DiscoverArea
            api="http://api"
            token={async () => "tok"}
            onChoose={() => {}}
            profileSection={() => null}
            {...(account === undefined ? {} : { account })}
          />
          <Probe />
        </AnnouncerProvider>
      </MemoryRouter>
    </FeaturesProvider>,
  );

const radio = (name: string) => screen.getByRole("button", { name });
const checked = (name: string) => radio(name).getAttribute("aria-pressed") === "true";
const suggestionsShown = () => screen.findByText("Keine neuen Vorschläge.");
const catalogShown = () => screen.findByRole("heading", { level: 2, name: "Katalog" });

beforeAll(async () => {
  await Promise.all([
    import("../../../discover/discover-page/discover-page"),
    import("../../../catalog/species-page/species-page"),
  ]);
}, 30_000);

beforeEach(() => {
  setViewportWidth(360);
  window.localStorage.clear();
  stubServer();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("US-QS-14 the destination Entdecken with its switch Vorschläge | Katalog", () => {
  it("US-QS-14 · US-ENT-01 without address and stored choice the suggestions show, under one heading Entdecken", async () => {
    renderAt("/discover");
    await suggestionsShown();
    expect(checked("Vorschläge")).toBe(true);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Entdecken");
  });

  it("US-QS-14 · US-BES-01 the address with view=catalog shows the species catalog under the same single heading", async () => {
    renderAt("/discover?view=catalog");
    await catalogShown();
    expect(checked("Katalog")).toBe(true);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Entdecken");
  });

  it("US-ENT-07 the address with zone=3 asks for the suggestions of that zone; a bad zone asks for none", async () => {
    renderAt("/discover?zone=3");
    await suggestionsShown();
    const asked = () => vi.mocked(fetch).mock.calls.map(([u]) => String(u));
    expect(asked().some((u) => u.includes("/discover/suggestions") && u.includes("zone=3"))).toBe(
      true,
    );
    cleanup();
    vi.mocked(fetch).mockClear();
    renderAt("/discover?zone=9");
    await suggestionsShown();
    expect(asked().some((u) => u.includes("zone="))).toBe(false);
  });

  it("US-ENT-07 · F-0239 the address with zone=1 (a typed one) shows the plain stack, without a zone line and without the zone in the request", async () => {
    renderAt("/discover?view=suggestions&zone=1");
    await suggestionsShown();
    const asked = vi.mocked(fetch).mock.calls.map(([u]) => String(u));
    expect(asked.filter((u) => u.includes("/discover/suggestions"))).toHaveLength(1);
    expect(asked.some((u) => u.includes("zone="))).toBe(false);
    expect(screen.queryByText(/^Vorschläge für /)).toBeNull();
    expect(screen.queryByText(/^Keine Vorschläge für /)).toBeNull();
  });

  it("US-ENT-12 the account of the area reaches the stack, which keeps its cards on this device under it; without one it keeps nothing", async () => {
    const card = {
      species: "Ficus lyrata",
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
    };
    stubServer({ suggestions: [card], zoneFilter: null, empty: null, more: false });
    renderAt("/discover", undefined, "acc-1");
    await screen.findByRole("heading", { name: "Ficus lyrata" });
    expect(window.localStorage.getItem(`${DECK_POSITION_KEY}.acc-1`)).toContain("Ficus lyrata");
    cleanup();
    window.localStorage.clear();
    renderAt("/discover");
    await screen.findByRole("heading", { name: "Ficus lyrata" });
    expect(window.localStorage.getItem(`${DECK_POSITION_KEY}.acc-1`)).toBeNull();
  });

  it("US-QS-14 the stored choice is used when the address has none", async () => {
    window.localStorage.setItem(DISCOVER_VIEW_KEY, "catalog");
    renderAt("/discover");
    await catalogShown();
    expect(checked("Katalog")).toBe(true);
  });

  it("US-QS-14 the address wins over the stored choice", async () => {
    window.localStorage.setItem(DISCOVER_VIEW_KEY, "catalog");
    renderAt("/discover?view=suggestions");
    await suggestionsShown();
    expect(checked("Vorschläge")).toBe(true);
  });

  it("US-QS-14 an unknown value in the address or in the storage falls back to the suggestions", async () => {
    window.localStorage.setItem(DISCOVER_VIEW_KEY, "unsinn");
    renderAt("/discover?view=unsinn");
    await suggestionsShown();
    expect(checked("Vorschläge")).toBe(true);
  });

  it("US-QS-14 a click on Katalog changes the address, remembers the choice, announces it and keeps the focus", async () => {
    renderAt("/discover");
    await suggestionsShown();
    await userEvent.click(radio("Katalog"));
    expect(screen.getByTestId("address").textContent).toBe("/discover?view=catalog");
    expect(window.localStorage.getItem(DISCOVER_VIEW_KEY)).toBe("catalog");
    await catalogShown();
    expect(document.activeElement).toBe(radio("Katalog"));
    expect(document.querySelector("[aria-live=polite]")?.textContent).toContain("Katalog");
  });

  it("US-QS-34 · SG-NAV-05 · SG-TOUCH-07 a tap and a swipe below the switch both replace the history entry, so one Back leaves Entdecken", async () => {
    renderAt("/discover", undefined, undefined, ["/today"]);
    swipeSideways(await suggestionsShown());
    expect(screen.getByTestId("address").textContent).toBe("/discover?view=catalog");
    expect(checked("Katalog")).toBe(true);
    expect(document.activeElement).toBe(radio("Katalog"));
    expect(window.localStorage.getItem(DISCOVER_VIEW_KEY)).toBe("catalog");
    swipeSideways(await catalogShown(), "right");
    expect(checked("Vorschläge")).toBe(true);
    await userEvent.click(radio("Katalog"));
    await userEvent.click(radio("system back"));
    expect(screen.getByTestId("address").textContent).toBe("/today");
  });

  it("US-QS-14 the switch works from the keyboard and the focus stays on it", async () => {
    renderAt("/discover");
    await suggestionsShown();
    await userEvent.tab();
    expect(document.activeElement).toBe(radio("Vorschläge"));
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByTestId("address").textContent).toBe("/discover?view=catalog");
    await catalogShown();
    expect(document.activeElement).toBe(radio("Katalog"));
    await userEvent.tab({ shift: true });
    await userEvent.keyboard(" ");
    await suggestionsShown();
    expect(document.activeElement).toBe(radio("Vorschläge"));
  });

  it("US-QS-14 a failing storage neither breaks the switch nor the page", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    renderAt("/discover");
    await suggestionsShown();
    await act(async () => radio("Katalog").click());
    await waitFor(() => expect(checked("Katalog")).toBe(true));
    await catalogShown();
  });

  it("US-QS-14 the switch is a named group of two toggle buttons in the order Vorschläge, Katalog", async () => {
    renderAt("/discover");
    await suggestionsShown();
    const group = screen.getByRole("group", { name: "Ansicht von Entdecken" });
    expect([...group.querySelectorAll("button")].map((b) => b.textContent)).toEqual([
      "Vorschläge",
      "Katalog",
    ]);
  });
});

describe("US-ONB-09 the keeper's switch of the wishlist hides the suggestions with Wünschen and Kein Interesse", () => {
  /** One suggestion in the stack: a card with its buttons Kein Interesse, Später and Wünschen. */
  const stackWithCard = {
    suggestions: [
      {
        species: "Aspidistra elatior",
        germanName: "Schusterpalme",
        summary: "Eine robuste Zimmerpflanze.",
        family: "Asparagaceae",
        lightZone: 3,
        difficulty: 2,
        imageUrl: "https://upload.example/aspidistra.jpg",
        sourceUrl: "https://de.wikipedia.org/wiki/Aspidistra",
        attributes: { humidity: null, minTemperature: null, toxicToPets: null, growthSize: null },
        reasons: ["Diese Art hast du noch nicht gefangen."],
      },
    ],
    empty: null,
    zoneFilter: null,
    more: false,
  };

  it("US-ONB-09 with wishlist off Entdecken offers the catalog only: no Vorschläge, no Wünschen and no Kein Interesse, and no suggestion is asked", async () => {
    stubServer(stackWithCard);
    renderAt("/discover?view=suggestions", { wishlist: false });
    await catalogShown();
    expect(screen.queryByRole("button", { name: "Vorschläge" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Wünschen" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Kein Interesse" })).toBeNull();
    const asked = vi.mocked(fetch).mock.calls.map(([u]) => new URL(String(u)).pathname);
    expect(asked).not.toContain("/discover/suggestions");
  });

  it("US-ONB-09 with wishlist on Entdecken shows the card with Kein Interesse and Wünschen", async () => {
    stubServer(stackWithCard);
    renderAt("/discover", { wishlist: true });
    expect(await screen.findByRole("article")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Kein Interesse" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Wünschen" })).toBeTruthy();
  });

  it("US-ONB-09 with discover off Entdecken offers the catalog only, as before", async () => {
    renderAt("/discover", { discover: false, wishlist: true });
    await catalogShown();
    expect(screen.queryByRole("button", { name: "Vorschläge" })).toBeNull();
  });
});

/** Holds the answer of one path until the returned function is called (US-QS-14 issue 1697). */
function holdPath(path: string): () => void {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((done) => {
    release = done;
  });
  const fetchFn = vi.mocked(fetch);
  const base = fetchFn.getMockImplementation() as typeof fetch;
  fetchFn.mockImplementation(async (url, init) => {
    if (new URL(String(url)).pathname === path) await gate;
    return base(url, init);
  });
  return release;
}

/** The loading statuses of the page: the status texts that say a part is loading (DS-56), not the messages. */
const loadingStatuses = () =>
  screen.queryAllByRole("status").filter((s) => /geladen/.test(s.textContent ?? ""));

describe("US-QS-14 issue 1697 · Entdecken shows its shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow suggestions load shows one card skeleton with its loading text, then the card once", async () => {
    const release = holdPath("/discover/suggestions");
    renderAt("/discover");
    await waitFor(() => expect(loadingStatuses()).toHaveLength(1));
    expect(loadingStatuses()[0]?.textContent).toContain("Vorschläge werden geladen …");
    release();
    await suggestionsShown();
    expect(loadingStatuses()).toHaveLength(0);
  });

  it("US-QS-14 issue 1697 · a fast suggestions load shows no loading status at all", async () => {
    renderAt("/discover");
    await suggestionsShown();
    expect(loadingStatuses()).toHaveLength(0);
  });

  it("US-QS-14 issue 1697 · the catalog mode of a fast load shows no loading status at all", async () => {
    renderAt("/discover?view=catalog");
    await catalogShown();
    expect(loadingStatuses()).toHaveLength(0);
  });
});

/** An answer with one card of the species, to tell two reads apart on screen (US-ENT-12). */
function answerOfOne(species: string, germanName: string) {
  return {
    suggestions: [
      {
        species,
        germanName,
        summary: "Eine robuste Zimmerpflanze.",
        family: "Asparagaceae",
        lightZone: 3,
        difficulty: 2,
        imageUrl: "https://upload.example/card.jpg",
        sourceUrl: "https://de.wikipedia.org/wiki/Aspidistra",
        attributes: { humidity: null, minTemperature: null, toxicToPets: null, growthSize: null },
        reasons: ["Diese Art hast du noch nicht gefangen."],
      },
    ],
    empty: null,
    zoneFilter: null,
    more: true,
  };
}

describe("US-ENT-12 · issue 1652 Vorschläge keep the card in front while they read more", () => {
  it("US-ENT-12 · issue 1652 back from Katalog the same card is on screen at once, and the read that fills the stack does not replace it", async () => {
    let reads = 0;
    let answerSecond: () => void = () => undefined;
    const second = new Promise<void>((done) => {
      answerSecond = done;
    });
    const asked: URL[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const u = new URL(String(url));
        if (u.pathname === "/discover/suggestions") {
          reads += 1;
          asked.push(u);
          if (reads === 1) return response(200, answerOfOne("Aspidistra elatior", "Schusterpalme"));
          // The second read answers only when the test lets it: the card must be on screen meanwhile.
          await second;
          return response(200, answerOfOne("Ficus lyrata", "Geigenfeige"));
        }
        if (u.pathname === "/species") return response(200, { species: [] });
        return response(200, {});
      }),
    );
    renderAt("/discover");
    expect(await screen.findByRole("heading", { name: "Schusterpalme" })).toBeTruthy();
    await userEvent.click(radio("Katalog"));
    await catalogShown();
    await userEvent.click(radio("Vorschläge"));
    // Back on Vorschläge: the card is there at once, with no loading status (DS-09, DS-11, DS-57).
    expect(screen.getByRole("heading", { name: "Schusterpalme" })).toBeTruthy();
    expect(loadingStatuses()).toHaveLength(0);
    await waitFor(() => expect(reads).toBe(2));
    expect(asked[1]?.searchParams.getAll("hold")).toContain("Aspidistra elatior");
    answerSecond();
    // The new card goes behind the one in front, which stays.
    await waitFor(() => expect(screen.getAllByRole("article", { hidden: true })).toHaveLength(2));
    expect(screen.getByRole("heading", { name: "Schusterpalme" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Ficus lyrata" })).toBeNull();
  });
});

/** A catalog hit with the fields the list reads; the id tells it apart (US-QS-21). */
const catalogHit = (id: string, difficulty: 1 | 2 | 3) => ({
  id,
  latinName: `Species ${id}`,
  germanName: null,
  difficulty,
  reviewStatus: "reviewed",
  own: false,
  hit: null,
});

/**
 * The catalog with two species, easy s1 and medium s2, and a server that applies the filters itself (FR-BES-24): s1 is caught,
 * so `uncaught=1` leaves s2 only, and `difficulty=1` leaves s1 only. `asked` holds every request of the species search.
 */
function stubCatalog(failFiltered = false) {
  const asked: URL[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const u = new URL(String(url));
      if (u.pathname === "/species") {
        asked.push(u);
        if (failFiltered && u.searchParams.has("uncaught"))
          return response(500, { error: { code: "system.unexpected" } });
        const all = [catalogHit("s1", 1), catalogHit("s2", 2)];
        const kept = all
          .filter((s) => !u.searchParams.has("difficulty") || String(s.difficulty) === "1")
          .filter((s) => !u.searchParams.has("uncaught") || s.id !== "s1");
        return response(200, { species: kept, more: false, next: null });
      }
      return response(200, empty);
    }),
  );
  return asked;
}
const listed = () =>
  screen
    .queryAllByRole("button", { name: /^Species / })
    .map((b) => /Species (s\d)/.exec(b.textContent ?? "")?.[1]);
const uncaughtChip = () => screen.getByRole("button", { name: "Noch nicht gefangen" });
const pathsAsked = () => vi.mocked(fetch).mock.calls.map(([u]) => new URL(String(u)).pathname);

describe("US-QS-15 · US-QS-21 Entdecken: the chips Leicht and Noch nicht gefangen in the mode Katalog (issue 2587)", () => {
  it("US-QS-15 · US-QS-21 the mode Katalog shows both chips as one row under the search field, and Vorschläge shows none", async () => {
    stubCatalog();
    renderAt("/discover?view=catalog");
    await catalogShown();
    const group = screen.getByRole("group", { name: "Schnellfilter" });
    expect(group.getAttribute("data-scroll-x")).toBe("chips");
    expect([...group.querySelectorAll("button")].map((b) => b.textContent)).toEqual([
      "Leicht",
      "Noch nicht gefangen",
    ]);
    cleanup();
    renderAt("/discover?view=suggestions");
    await suggestionsShown();
    expect(screen.queryByRole("group", { name: "Schnellfilter" })).toBeNull();
  });

  it("US-QS-15 · US-QS-21 · FR-BES-24 the chips go to the server: Noch nicht gefangen sends uncaught=1 and shows the answer (s2), Leicht sends difficulty=1 (s1)", async () => {
    const asked = stubCatalog();
    renderAt("/discover?view=catalog");
    await waitFor(() => expect(listed()).toEqual(["s1", "s2"]));
    await userEvent.click(uncaughtChip());
    expect(screen.getByTestId("address").textContent).toBe("/discover?view=catalog&uncaught=1");
    await waitFor(() => expect(listed()).toEqual(["s2"]));
    expect(asked.at(-1)?.searchParams.get("uncaught")).toBe("1");
    await userEvent.click(uncaughtChip());
    await userEvent.click(screen.getByRole("button", { name: "Leicht" }));
    await waitFor(() => expect(listed()).toEqual(["s1"]));
    expect(asked.at(-1)?.searchParams.get("difficulty")).toBe("1");
    expect(asked.at(-1)?.searchParams.has("uncaught")).toBe(false);
  });

  it("US-QS-15 · US-QS-21 · FR-BES-24 an address with uncaught=1 asks the server for it at once: the chip works from the start, no ownership is read and no unfiltered list shows first (P-08, P-10)", async () => {
    const asked = stubCatalog();
    renderAt("/discover?view=catalog&uncaught=1");
    await waitFor(() => expect(listed()).toEqual(["s2"]));
    expect((uncaughtChip() as HTMLButtonElement).disabled).toBe(false);
    expect(uncaughtChip().getAttribute("aria-pressed")).toBe("true");
    expect(asked.every((u) => u.searchParams.get("uncaught") === "1")).toBe(true);
    expect(pathsAsked()).not.toContain("/pokedex/ownership");
  });

  it("US-QS-15 · US-QS-21 · FR-BES-24 a server that fails on the filter shows no list of s1 and s2 as if it had filtered (P-10)", async () => {
    stubCatalog(true);
    renderAt("/discover?view=catalog&uncaught=1");
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(listed()).toEqual([]);
    expect((uncaughtChip() as HTMLButtonElement).disabled).toBe(false);
  });
});

/** The server of a stack for one zone (US-ENT-07): what zone 2 answers is given; the plain stack has one card. */
const card = (species: string) => ({
  species,
  germanName: null,
  summary: "Ein Text.",
  summaryLanguage: "de",
  family: null,
  lightZone: 2,
  difficulty: 2,
  imageUrl: null,
  sourceUrl: null,
  attributes: { humidity: null, minTemperature: null, toxicToPets: null, growthSize: null },
  reasons: ["Diese Art hast du noch nicht gefangen."],
  exploration: false,
});
const zoneEmpty = (reason: "zone_catalog_empty" | "zone_all_decided") => ({
  suggestions: [],
  more: false,
  empty: {
    reason,
    text:
      reason === "zone_catalog_empty"
        ? "Im Katalog passt noch keine Art zu Lampe 2."
        : "Du hast über alle passenden Arten entschieden.",
    nextAction: "Du kannst eine Art vorschlagen.",
  },
  zoneFilter: {
    zone: 2,
    name: "Lampe 2",
    available: 0,
    shortfall: { text: "Für Lampe 2 ist keine passende Art mehr offen.", nextAction: "x" },
  },
});

function stubZoneServer(zoneAnswer: (decided: number) => unknown) {
  let decided = 0;
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const u = new URL(String(url));
    if (u.pathname === "/discover/decisions" && init?.method === "POST") {
      decided += 1;
      return response(200, { decision: "yes", saved: true });
    }
    if (u.pathname === "/discover/suggestions") {
      if (u.searchParams.has("zone")) return response(200, zoneAnswer(decided));
      return response(200, {
        suggestions: [card("Aloe vera")],
        more: false,
        empty: null,
        zoneFilter: null,
      });
    }
    return response(200, u.pathname === "/species" ? { species: [] } : {});
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}

describe("US-ENT-07 · F-0239 · F-0240 the empty stack of a zone leads on", () => {
  const address = () => screen.getByTestId("address").textContent;

  it("US-ENT-07 · F-0239 'Alle Vorschläge zeigen' drops the zone from the address and the request", async () => {
    const fetchFn = stubZoneServer((decided) =>
      decided === 0
        ? {
            ...zoneEmpty("zone_all_decided"),
            suggestions: [card("Ficus lyrata")],
            empty: null,
          }
        : zoneEmpty("zone_all_decided"),
    );
    renderAt("/discover?view=suggestions&zone=2");
    await userEvent.click(await screen.findByRole("button", { name: "Wünschen" }));
    expect(await screen.findByText(/über alle passenden Arten entschieden/)).toBeTruthy();
    await userEvent.click(screen.getByRole("link", { name: "Alle Vorschläge zeigen" }));
    expect(await screen.findByRole("heading", { name: "Aloe vera" })).toBeTruthy();
    expect(address()).toBe("/discover?view=suggestions");
    const last = new URL(String(fetchFn.mock.calls.at(-1)?.[0]));
    expect(last.pathname).toBe("/discover/suggestions");
    expect(last.searchParams.has("zone")).toBe(false);
    expect(last.searchParams.has("deck")).toBe(false);
  });

  it("US-ENT-07 · F-0240 'Art vorschlagen' lands on the proposal form at once, with the zone as its light zone", async () => {
    stubZoneServer(() => zoneEmpty("zone_catalog_empty"));
    renderAt("/discover?view=suggestions&zone=2");
    expect(
      await screen.findByRole("heading", { name: "Keine Vorschläge für Lampe 2" }),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("link", { name: "Art vorschlagen" }));
    expect(address()).toBe("/discover?view=catalog&sheet=propose&zone=2");
    await userEvent.type(await screen.findByLabelText(/Lateinischer Name/), "Dracaena trifasciata");
    await userEvent.selectOptions(screen.getByLabelText(/Wachstumsmaß/), "height");
    await userEvent.click(screen.getByRole("button", { name: "Weiter" }));
    await screen.findByText(/Schritt 2 von 2/);
    const level = screen.getByLabelText(/Standard-Lichtzone/) as HTMLSelectElement;
    expect(level.value).toBe("2");
  });

  it("US-ENT-01 · F-0240 'Art vorschlagen' of an empty stack without a zone opens the form with no light zone", async () => {
    renderAt("/discover?view=suggestions");
    await suggestionsShown();
    await userEvent.click(screen.getByRole("link", { name: "Art vorschlagen" }));
    expect(address()).toBe("/discover?view=catalog&sheet=propose");
    await userEvent.type(await screen.findByLabelText(/Lateinischer Name/), "Dracaena trifasciata");
    await userEvent.selectOptions(screen.getByLabelText(/Wachstumsmaß/), "height");
    await userEvent.click(screen.getByRole("button", { name: "Weiter" }));
    await screen.findByText(/Schritt 2 von 2/);
    expect((screen.getByLabelText(/Standard-Lichtzone/) as HTMLSelectElement).value).toBe("");
  });
});
