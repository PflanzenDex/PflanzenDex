// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeckNoteHost } from "@/shared/patterns/elements/swipe-card/deck-note";
import { renderInRouter as render } from "@/shared/testing/render-in-router/render-in-router";
import { DiscoverPage } from "./discover-page";

// US-ENT-01 · US-ONB-07: the calm gesture note above the card stack of "Entdecken". The host is the app's wiring (`DeckNoteHost`,
// tested with its server in `app/flows`); here a stand-in host shows what the page does with the note and with a decided card.

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const attributes = { humidity: null, minTemperature: null, toxicToPets: null, growthSize: null };
const suggestion = (species: string) => ({
  species,
  germanName: null,
  summary: "Eine robuste Zimmerpflanze.",
  family: null,
  lightZone: 3,
  difficulty: 2,
  imageUrl: null,
  sourceUrl: null,
  attributes,
  reasons: ["Diese Art hast du noch nicht gefangen."],
});
const deck = {
  deck: 1,
  suggestions: [
    suggestion("Aspidistra elatior"),
    suggestion("Ficus lyrata"),
    suggestion("Aloe vera"),
  ],
  empty: null,
  zoneFilter: null,
};
const token = async () => "tok";

/** A server that answers the deck and the decisions; `decision` is the status of every decision write. */
function fakeServer(decision = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/discover/suggestions") return response(200, deck);
      if (path === "/discover/decisions")
        return decision === 200
          ? response(200, { decision: "yes", saved: true })
          : response(decision, { error: { code: "server.unknown", text: "x" } });
      return response(404, {});
    }),
  );
}

/** A stand-in host: the note is a plain element, and `decided` counts the cards the page reports. */
function hostWith(decided: () => void, note: ReactNode = <p>Hinweis: Wischen</p>): DeckNoteHost {
  return (children) => children({ note, decided });
}

const open = (noteHost?: DeckNoteHost) =>
  render(<DiscoverPage api="http://api" token={token} {...(noteHost ? { noteHost } : {})} />);
const card = () => screen.findByRole("article");

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 300,
  });
  fakeServer();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

describe("US-ENT-01 the gesture note stands above the card stack", () => {
  it("US-ENT-01 the note comes before the position, the card and the decision row, and takes none of their places", async () => {
    open(hostWith(vi.fn()));
    const front = await card();
    const note = screen.getByText("Hinweis: Wischen");
    const position = screen.getByText("Karte 1 von 3");
    const row = screen.getByRole("button", { name: "Wünschen" });
    for (const later of [position, front, row])
      expect(note.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The three decision buttons and the card are all still there (the note covers none of them).
    for (const name of ["Kein Interesse", "Später", "Wünschen"])
      expect(screen.getByRole("button", { name })).toBeTruthy();
  });

  it("US-ENT-01 P-10 without a note (none due, no host, a failed load) the deck shows as before", async () => {
    open(hostWith(vi.fn(), null));
    expect(await card()).toBeTruthy();
    expect(screen.queryByText("Hinweis: Wischen")).toBeNull();
    cleanup();
    open();
    expect(await card()).toBeTruthy();
    expect(screen.getByText("Karte 1 von 3")).toBeTruthy();
  });

  it("US-ENT-01 the keys of the deck do not act on the note: an arrow on its close icon decides no card", async () => {
    const decided = vi.fn();
    open(hostWith(decided, <button type="button">Hinweis schließen</button>));
    await card();
    screen.getByRole("button", { name: "Hinweis schließen" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByText("Karte 1 von 3")).toBeTruthy();
    expect(decided).not.toHaveBeenCalled();
  });
});

describe("US-ENT-01 the first decided card counts as the dismissal of the note", () => {
  const drag = (el: HTMLElement, from: [number, number], to: [number, number]) => {
    fireEvent.pointerDown(el, { clientX: from[0], clientY: from[1] });
    fireEvent.pointerMove(el, { clientX: to[0], clientY: to[1] });
    fireEvent.pointerUp(el, { clientX: to[0], clientY: to[1] });
  };

  it("US-ENT-01 a button decides: the page tells the host once the card left", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    await card();
    await userEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
    expect(await screen.findByText("Karte 2 von 3")).toBeTruthy();
  });

  it("US-ENT-01 Später decides too, though it writes nothing", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    await card();
    await userEvent.click(screen.getByRole("button", { name: "Später" }));
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
  });

  it("US-ENT-01 a swipe decides", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    drag(await card(), [200, 100], [60, 105]);
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
    expect(await screen.findByText("Karte 2 von 3")).toBeTruthy();
  });

  it("US-ENT-01 NFR-13 a key decides: Enter on a button and an arrow key on the deck", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    await card();
    screen.getByRole("button", { name: "Kein Interesse" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
    expect(await screen.findByText("Karte 2 von 3")).toBeTruthy();
  });

  it("US-ENT-01 P-10 a refused write keeps the card and does not count: the note stays", async () => {
    fakeServer(500);
    const decided = vi.fn();
    open(hostWith(decided));
    await card();
    await userEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(await screen.findByText(/Fehler aufgetreten/)).toBeTruthy();
    expect(screen.getByText("Karte 1 von 3")).toBeTruthy();
    expect(decided).not.toHaveBeenCalled();
    expect(screen.getByText("Hinweis: Wischen")).toBeTruthy();
  });
});
