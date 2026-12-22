// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { todayLocal } from "@/shared/data";
import { renderInRouter } from "@/shared/testing/render-in-router/render-in-router";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import {
  DECK_POSITION_KEY,
  readDeckPosition,
  saveDeckPosition,
} from "@/shared/platform/browser/deck-position";
import { DiscoverPage } from "./discover-page";

// US-ENT-01 (issue 2067): the deck reopens at the card the keeper saw last, on this device, per account, with no server state.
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
const deckOf = (deck: number, names: readonly string[]) => ({
  deck,
  suggestions: names.map(suggestion),
  empty: null,
  zoneFilter: null,
});
const NAMES = ["Ficus lyrata", "Aloe vera", "Hoya carnosa"] as const;
const token = async () => "tok";
const URL_OF_LIST = "/discover?view=suggestions";
const TODAY = () => todayLocal();

let requests: string[];
beforeEach(() => {
  requests = [];
  window.localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const u = new URL(String(url));
      requests.push(`${u.pathname}${u.search}`);
      if (u.pathname === "/discover/decisions")
        return response(200, { decision: "no", saved: true });
      if (u.pathname !== "/discover/suggestions") return response(404, {});
      // The server derives the deck again on every request; deck 2 lists the same species in another order.
      return u.searchParams.get("deck") === "2"
        ? response(200, deckOf(2, ["Ficus lyrata", "Aloe vera", "Hoya carnosa"]))
        : response(200, deckOf(1, NAMES));
    }),
  );
  setViewportWidth(1024);
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const page = (account?: string) => (
  <DiscoverPage api="http://api" token={token} {...(account === undefined ? {} : { account })} />
);
/** A visit that starts anew: the page is mounted again, as after a reload or a return to the tab. */
const visit = (account?: string) => renderInRouter(page(account), { url: URL_OF_LIST });

describe("US-ENT-01 the deck reopens at the card last seen (issue 2067)", () => {
  it("US-ENT-01 a reload shows the card in front when the keeper left, and 'Karte n von m' names its position", async () => {
    const first = visit("acc-1");
    await screen.findByRole("heading", { name: "Ficus lyrata" });
    await userEvent.click(screen.getByRole("button", { name: "Später" }));
    await screen.findByRole("heading", { name: "Aloe vera" });
    first.unmount();
    visit("acc-1");
    expect(await screen.findByRole("heading", { name: "Aloe vera" })).toBeTruthy();
    expect(screen.getByText("Karte 2 von 3")).toBeTruthy();
  });

  it("US-ENT-01 the position follows each move, also when a card is taken back", async () => {
    const first = visit("acc-1");
    await screen.findByRole("heading", { name: "Ficus lyrata" });
    await userEvent.click(screen.getByRole("button", { name: "Später" }));
    // The card flies before it moves on: the next press counts once the next card is in front.
    await screen.findByRole("heading", { name: "Aloe vera" });
    await userEvent.click(screen.getByRole("button", { name: "Später" }));
    await screen.findByRole("heading", { name: "Hoya carnosa" });
    // The record is written in an effect that may run after the heading shows: wait for it (issue 3085).
    await waitFor(() => expect(readDeckPosition("acc-1", TODAY())).toBe("Hoya carnosa"));
    first.unmount();
    visit("acc-1");
    expect(await screen.findByText("Karte 3 von 3")).toBeTruthy();
  });

  it("US-ENT-01 the position is never read for another account: it starts at the first card", async () => {
    const first = visit("acc-1");
    await screen.findByRole("heading", { name: "Ficus lyrata" });
    await userEvent.click(screen.getByRole("button", { name: "Später" }));
    await screen.findByRole("heading", { name: "Aloe vera" });
    first.unmount();
    visit("acc-2");
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    expect(screen.getByText("Karte 1 von 3")).toBeTruthy();
  });

  it("US-ENT-01 a stored card that is not in the deck (decided elsewhere, or another day's deck) starts at the first card", async () => {
    saveDeckPosition("acc-1", TODAY(), "Monstera deliciosa");
    visit("acc-1");
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    expect(screen.getByText("Karte 1 von 3")).toBeTruthy();
  });

  it("US-ENT-01 a position of another day starts at the first card, though its card is in today's deck", async () => {
    saveDeckPosition("acc-1", "2000-01-01", "Aloe vera");
    visit("acc-1");
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    expect(screen.getByText("Karte 1 von 3")).toBeTruthy();
  });

  it("US-ENT-01 · P-10 a device that cannot read or keep the position shows the first card and the deck still works", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    visit("acc-1");
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Später" }));
    expect(await screen.findByRole("heading", { name: "Aloe vera" })).toBeTruthy();
    expect(screen.getByText("Karte 2 von 3")).toBeTruthy();
  });

  it("US-ENT-01 the end of the deck clears the position, so the next visit starts at the first card", async () => {
    const first = visit("acc-1");
    await screen.findByRole("heading", { name: "Ficus lyrata" });
    for (const name of NAMES) {
      await screen.findByRole("heading", { name });
      await userEvent.click(screen.getByRole("button", { name: "Kein Interesse" }));
    }
    await screen.findByRole("heading", { name: "Für heute durch" });
    // The record is dropped in an effect that may run after the heading shows: wait for it (issue 3085).
    await waitFor(() =>
      expect(window.localStorage.getItem(`${DECK_POSITION_KEY}.acc-1`)).toBeNull(),
    );
    first.unmount();
    visit("acc-1");
    expect(await screen.findByText("Karte 1 von 3")).toBeTruthy();
  });

  it("US-ENT-01 'Neuer Stapel' starts at its first card and ignores the position of the earlier visit", async () => {
    // The device kept the position of the earlier visit; this visit opens at it, then goes on to a new deck.
    saveDeckPosition("acc-1", TODAY(), "Hoya carnosa");
    visit("acc-1");
    await screen.findByText("Karte 3 von 3");
    // A refused removal leaves the old record: the new deck must still not start at it.
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await userEvent.click(await screen.findByRole("button", { name: "Kein Interesse" }));
    await userEvent.click(await screen.findByRole("button", { name: "Neuer Stapel" }));
    expect(await screen.findByText("Karte 1 von 3")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
  });

  it("US-ENT-01 without an account the deck keeps nothing on the device and starts at the first card", async () => {
    saveDeckPosition("acc-1", TODAY(), "Aloe vera");
    visit();
    expect(await screen.findByText("Karte 1 von 3")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Später" }));
    await screen.findByRole("heading", { name: "Aloe vera" });
    expect(window.localStorage.getItem(`${DECK_POSITION_KEY}.acc-1`)).toContain("Aloe vera");
    expect(window.localStorage.length).toBe(1);
  });

  it("US-ENT-01 an account id that arrives after the first render still restores the saved card, and nothing is written before it is known", async () => {
    saveDeckPosition("acc-1", TODAY(), "Aloe vera");
    const view = visit();
    await screen.findByRole("heading", { name: "Ficus lyrata" });
    // No account yet: the record of the account stays as it was, and no other record appears.
    expect(readDeckPosition("acc-1", TODAY())).toBe("Aloe vera");
    expect(window.localStorage.length).toBe(1);
    view.rerender(page("acc-1"));
    expect(await screen.findByRole("heading", { name: "Aloe vera" })).toBeTruthy();
    expect(screen.getByText("Karte 2 von 3")).toBeTruthy();
    expect(readDeckPosition("acc-1", TODAY())).toBe("Aloe vera");
  });

  it("US-ENT-01 the server stores nothing: the position is never sent in a request", async () => {
    const first = visit("acc-1");
    await screen.findByRole("heading", { name: "Ficus lyrata" });
    await userEvent.click(screen.getByRole("button", { name: "Später" }));
    await screen.findByRole("heading", { name: "Aloe vera" });
    first.unmount();
    visit("acc-1");
    await screen.findByText("Karte 2 von 3");
    expect(requests.filter((r) => r.includes("Aloe"))).toEqual([]);
    expect(requests.every((r) => r.startsWith("/discover/suggestions"))).toBe(true);
  });
});
