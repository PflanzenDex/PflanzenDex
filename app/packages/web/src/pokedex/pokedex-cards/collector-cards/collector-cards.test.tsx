// @vitest-environment jsdom
import type { CollectorCard } from "@pflanzendex/core";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { expectQuietLoadingLine } from "@/shared/testing/quiet-loading-line";
import { plain } from "@/shared/testing/plain-text";
import { CollectorCards } from "./collector-cards";
import table from "./collector-cards.de.json";
import { CollectorCardsSkeleton } from "./collector-cards.skeleton";
import { CARD_PART, rememberCard } from "./card-place";

const card = (extra: Partial<CollectorCard>): CollectorCard => ({
  number: 1,
  species: "Ficus benjamina",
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
  imageUrl: "https://upload.example/leaf.jpg",
  sourceUrl: null,
  family: "Cactaceae",
  caughtDate: null,
  specimenCount: 0,
  ...extra,
});
const THREE = [
  card({ state: "caught", germanName: "Birkenfeige", specimenCount: 1 }),
  card({ number: 2, species: "Ficus lyrata" }),
  card({ number: 3, species: "Aloe vera", state: "caught", imageUrl: null }),
];
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const answer = (cards: readonly CollectorCard[]) =>
  vi.fn<typeof fetch>(async () => response(200, { cards }));

/** The address of the router, so a test sees where a tile and the way back lead. */
function Where() {
  const { pathname } = useLocation();
  return <output data-testid="where">{pathname}</output>;
}

const view = () =>
  render(
    <MemoryRouter
      initialEntries={["/collection?view=species", "/collection/cards"]}
      initialIndex={1}
    >
      <CollectorCards api="http://api" token={token} />
      <Where />
    </MemoryRouter>,
  );

const tiles = () => screen.getByRole("grid", { name: "Sammlerkarten" });
const links = () => within(tiles()).getAllByRole("link");

/** A fake IntersectionObserver: `reach` reports that the end of the grid comes near. jsdom has none of its own. */
function stubIntersection() {
  const active = new Set<IntersectionObserverCallback>();
  class FakeObserver {
    constructor(private readonly callback: IntersectionObserverCallback) {
      active.add(callback);
    }
    observe() {}
    unobserve() {}
    disconnect() {
      active.delete(this.callback);
    }
    takeRecords() {
      return [];
    }
  }
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  const near = [{ isIntersecting: true } as IntersectionObserverEntry];
  return () =>
    act(() => {
      for (const callback of active) callback(near, {} as IntersectionObserver);
    });
}

beforeEach(() => {
  setViewportWidth(360);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-POK-01 · US-QS-32 the collector cards are a page with a grid of small cards (Q-92, issue 1855)", () => {
  it("US-POK-01 · US-QS-22 the page has its title, one tile per card in catalog order and the way back to the species", async () => {
    const fetchFn = answer(THREE);
    vi.stubGlobal("fetch", fetchFn);
    view();
    await screen.findByRole("grid", { name: "Sammlerkarten" });
    expect(screen.getByRole("heading", { level: 1, name: "Sammlerkarten" })).toBeTruthy();
    expect(links().map((l) => l.getAttribute("href"))).toEqual([
      "/collection/card/Ficus%20benjamina",
      "/collection/card/Ficus%20lyrata",
      "/collection/card/Aloe%20vera",
    ]);
    // The drawing of an uncaught tile carries line breaks: only the words count.
    expect(links().map((l) => plain(l.textContent).replace(/\s+/g, " ").trim())).toEqual([
      "#001, gefangenBirkenfeigeFicus benjamina",
      "#002 · noch nicht gefangenFicus lyrata",
      "#003, gefangenAloe vera",
    ]);
    expect(String(fetchFn.mock.calls[0]?.[0])).toMatch(/^http:\/\/api\/pokedex\/cards\?timeZone=/);
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(screen.getByTestId("where").textContent).toBe("/collection");
  });

  it("SG-NAV-05 with a card open beside the grid the chevron still leads to the species list, not only out of the card", async () => {
    vi.stubGlobal("fetch", answer(THREE));
    render(
      <MemoryRouter
        initialEntries={[
          "/collection?view=species",
          "/collection/cards",
          "/collection/card/Ficus%20lyrata",
        ]}
        initialIndex={2}
      >
        <CollectorCards api="http://api" token={token} />
        <Where />
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Zurück zur Sammlung" }));
    expect(screen.getByTestId("where").textContent).toBe("/collection");
  });

  it("US-POK-01 a caught tile shows its photo, loaded when it comes near; an uncaught one the silhouette of its family", async () => {
    vi.stubGlobal("fetch", answer(THREE));
    view();
    await screen.findByRole("grid", { name: "Sammlerkarten" });
    const [caught, missing, bare] = links() as [HTMLElement, HTMLElement, HTMLElement];
    expect(caught.querySelector("img")?.getAttribute("loading")).toBe("lazy");
    expect(missing.querySelector("img")).toBeNull();
    expect(missing.querySelector("[data-motif]")?.getAttribute("data-motif")).toBe("cactus");
    expect(missing.getAttribute("data-state")).toBe("missing");
    expect(bare.querySelector("img")).toBeNull();
    expect(bare.querySelector("[data-motif]")).not.toBeNull();
  });

  it("US-POK-01 a tile is the one control of its card: no 'Mehr', no dialog, and a tap opens the page of the card", async () => {
    vi.stubGlobal("fetch", answer(THREE));
    view();
    await screen.findByRole("grid", { name: "Sammlerkarten" });
    expect(within(tiles()).queryByRole("button")).toBeNull();
    const tile = links()[1] as HTMLElement;
    await userEvent.click(tile);
    expect(screen.getByTestId("where").textContent).toBe("/collection/card/Ficus%20lyrata");
    expect(screen.queryByRole("dialog")).toBeNull();
    // WCAG 2.4.3: the tile holds the focus when it was tapped, so a Back can find it again (Safari focuses no link).
    expect(document.activeElement).toBe(tile);
  });

  it("US-POK-01 · SG-LIST-01 · US-QS-15 with 1,000 species one part is drawn, and the next one as the end comes near", async () => {
    const reach = stubIntersection();
    const many = Array.from({ length: 1000 }, (_, i) =>
      card({ number: i + 1, species: `Species ${i + 1}` }),
    );
    vi.stubGlobal("fetch", answer(many));
    view();
    await screen.findByRole("grid", { name: "Sammlerkarten" });
    expect(links()).toHaveLength(CARD_PART);
    expect(tiles().getAttribute("aria-rowcount")).toBe("1000");
    reach();
    expect(links()).toHaveLength(2 * CARD_PART);
    expect(screen.queryByRole("button", { name: /^(Zurück|Weiter|Mehr laden)$/ })).toBeNull();
  });

  it("US-POK-01 without a tree it says what happens next instead of staying blank (P-09)", async () => {
    vi.stubGlobal("fetch", answer([]));
    view();
    expect(await screen.findByText(/Noch keine Sammlerkarten/)).toBeTruthy();
    expect(screen.queryByRole("grid")).toBeNull();
  });

  it("US-POK-01 a failing load shows the error with a retry (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } }),
      ),
    );
    view();
    expect((await screen.findByRole("alert")).textContent).toContain("Der Server antwortet nicht.");
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });

  // Last: what the grid remembers lasts as long as the app runs.
  it("US-QS-32 back from a card the grid draws as far as the card open last", async () => {
    stubIntersection();
    const many = Array.from({ length: 200 }, (_, i) =>
      card({ number: i + 1, species: `Species ${i + 1}` }),
    );
    vi.stubGlobal("fetch", answer(many));
    rememberCard("Species 100");
    view();
    await screen.findByRole("grid", { name: "Sammlerkarten" });
    expect(links()).toHaveLength(3 * CARD_PART);
  });
});

/** A caught species with one caught cultivar of it, and a species not caught yet. */
const WITH_CULTIVAR = [
  card({
    species: "Monstera deliciosa",
    state: "caught",
    specimenCount: 1,
    cultivars: [
      {
        speciesId: "c1",
        latinName: "Monstera deliciosa 'Thai Constellation'",
        germanName: null,
        specimenCount: 1,
        caughtDate: { date: "2027-01-02", source: "caught_at" },
      },
    ],
  }),
  card({ number: 2, species: "Ficus lyrata" }),
];

/** A grid longer than the window: jsdom has no layout, so the end marker reads this. */
function stubTallList() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly callback: () => void) {}
      observe() {
        this.callback();
      }
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    top: 0,
    bottom: 5000,
  } as DOMRect);
}

describe("US-VAR-02 a caught cultivar is an extra card under its species (US-POK-01)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("US-VAR-02 it stands after its species card with the same number, marked as a cultivar, and opens its entry", async () => {
    vi.stubGlobal("fetch", answer(WITH_CULTIVAR));
    view();
    await screen.findByRole("grid", { name: "Sammlerkarten" });
    expect(links().map((l) => l.getAttribute("href"))).toEqual([
      "/collection/card/Monstera%20deliciosa",
      "/collection/species/c1",
      "/collection/card/Ficus%20lyrata",
    ]);
    const cultivar = links()[1] as HTMLElement;
    expect(plain(cultivar.textContent).replace(/\s+/g, " ").trim()).toBe(
      "#001 · Sorte, gefangenMonstera deliciosa 'Thai Constellation'",
    );
    expect(cultivar.querySelector("img")).toBeNull();
    await userEvent.click(cultivar);
    expect(screen.getByTestId("where").textContent).toBe("/collection/species/c1");
  });

  it("US-VAR-02 it counts as no species: the end of the grid names the species cards only", async () => {
    stubTallList();
    vi.stubGlobal("fetch", answer(WITH_CULTIVAR));
    view();
    expect(await screen.findByText("Das waren alle 2")).toBeTruthy();
    expect(links()).toHaveLength(3);
  });
});

describe("US-QS-32 · the collector cards open with the skeleton of the grid at once (SG-STATE-02)", () => {
  it("US-QS-32 · the skeleton shows one status with the loading text and a quiet line after 1 s", () =>
    expectQuietLoadingLine(<CollectorCardsSkeleton label={table["loading"]} />));
});
