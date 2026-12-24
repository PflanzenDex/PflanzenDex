// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeckNoteHost } from "@/shared/patterns/elements/swipe-card/deck-note";
import { MatchPage } from "./match";

// US-TAU-02 · US-ONB-07: the calm gesture note above the card stack of the match deck. The host is the app's wiring (`DeckNoteHost`,
// tested with its server in `app/flows`); here a stand-in host shows what the page does with the note and with an answered card.

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const card = (n: number) => ({
  ownerName: `Ben${n}`,
  offerId: `o${n}`,
  specimenId: `s${n}`,
  type: "cutting",
  mode: "swap",
  wish: "Ein Ableger",
  note: "Gut bewurzelt",
  offeredAt: "2026-10-08T10:00:00.000Z",
  photosShared: false,
  specimenName: "Ableger",
  speciesLatin: `Aloe vera ${n}`,
  speciesGerman: `Echte Aloe ${n}`,
  health: { treatmentOpen: false, lastTreated: null },
  phase: "dormancy",
  lack: true,
  onWishlist: true,
  requested: false,
  reasons: [{ kind: "wishlist", species: `Aloe vera ${n}`, reasoning: null }],
  imageUrl: null,
  imageSourceUrl: null,
});

/** The deck of three offers; `answer` is the status of the write of No and Later, `yes` the status of "Anfragen". */
function fakeServer(answer = 200, yes = 201) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      if (u.pathname === "/exchange/match")
        return response(200, { cards: [card(1), card(2), card(3)], entries: [], empty: null });
      if (u.pathname.endsWith("/answer"))
        return answer === 200
          ? response(200, { answeredOn: "2026-10-18" })
          : response(answer, { error: { code: "server.unknown", text: "x" } });
      if (init?.method === "POST")
        return yes === 201
          ? response(201, { outcome: "requested", swapId: "sw1" })
          : response(yes, { error: { code: "server.unknown", text: "x" } });
      return response(404, {});
    }),
  );
}

/** A stand-in host: the note is a plain element, and `decided` counts the cards the page reports. */
function hostWith(decided: () => void, note: ReactNode = <p>Hinweis: Wischen</p>): DeckNoteHost {
  return (children) => children({ note, decided });
}

const open = (noteHost?: DeckNoteHost) =>
  render(
    <MemoryRouter>
      <MatchPage api="http://api" token={token} {...(noteHost ? { noteHost } : {})} />
    </MemoryRouter>,
  );
const current = () => screen.findByRole("article");
const press = (name: RegExp | string) => userEvent.click(screen.getByRole("button", { name }));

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

describe("US-TAU-02 · US-QS-15 the match deck keeps its room while the gesture note shows", () => {
  it("US-TAU-02 · US-QS-32 the answers flow in the page: their list is no scroll region of its own, so the note and the deck scroll as one view", async () => {
    open(hostWith(vi.fn()));
    await current();
    const region = screen.getByRole("region", { name: "Deine Antworten auf Angebote" });
    expect(region.closest("[data-scroll-region]")).toBeNull();
    expect(region.className).not.toContain("min-h-16");
  });
});

describe("US-TAU-02 the gesture note stands above the card stack of the match deck", () => {
  it("US-TAU-02 the note comes before the counter, the card and the decision buttons", async () => {
    open(hostWith(vi.fn()));
    const front = await current();
    const note = screen.getByText("Hinweis: Wischen");
    const counter = screen.getByText("Karte 1 von 3");
    const buttons = [/^Ablehnen:/, /^Später/, /^Anfragen/].map((name) =>
      screen.getByRole("button", { name }),
    );
    for (const later of [counter, front, ...buttons])
      expect(note.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("US-TAU-02 P-10 without a note (none due, no host) the deck shows as before", async () => {
    open(hostWith(vi.fn(), null));
    expect(await current()).toBeTruthy();
    expect(screen.queryByText("Hinweis: Wischen")).toBeNull();
    cleanup();
    open();
    expect(await current()).toBeTruthy();
    expect(screen.getByText("Karte 1 von 3")).toBeTruthy();
  });
});

describe("US-TAU-02 the first answered card counts as the dismissal of the note", () => {
  const drag = (el: HTMLElement, from: [number, number], to: [number, number]) => {
    fireEvent.pointerDown(el, { clientX: from[0], clientY: from[1] });
    fireEvent.pointerMove(el, { clientX: to[0], clientY: to[1] });
    fireEvent.pointerUp(el, { clientX: to[0], clientY: to[1] });
  };

  it("US-TAU-02 Ablehnen by button: the page tells the host once the answer is stored", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    await current();
    await press(/^Ablehnen:/);
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
    expect(await screen.findByText("Karte 2 von 3")).toBeTruthy();
  });

  it("US-TAU-02 Später by button and by a swipe up decide too", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    await current();
    await press(/^Später/);
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
    // The second card is shown after the first answer is committed: wait for it before the swipe.
    await screen.findByText("Karte 2 von 3");
    drag(await current(), [150, 300], [150, 120]);
    await waitFor(() => expect(decided).toHaveBeenCalledTimes(2));
  });

  it("US-TAU-02 a swipe to the left is Ablehnen and decides", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    drag(await current(), [250, 100], [100, 105]);
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
  });

  it("US-TAU-02 Anfragen decides once the request is sent", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    await current();
    await press(/^Anfragen/);
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
  });

  it("US-TAU-02 FR-TAU-03 a swipe to the right sends the request at once, so it decides like the button", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    drag(await current(), [50, 100], [250, 105]);
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
    expect(await screen.findByText("Karte 2 von 3")).toBeTruthy();
  });

  it("US-TAU-02 P-10 a refused write keeps the card and does not count: the note stays", async () => {
    fakeServer(500);
    const decided = vi.fn();
    open(hostWith(decided));
    await current();
    await press(/^Ablehnen:/);
    expect(await screen.findByText(/Fehler aufgetreten/)).toBeTruthy();
    expect(screen.getByText("Karte 1 von 3")).toBeTruthy();
    expect(decided).not.toHaveBeenCalled();
    expect(screen.getByText("Hinweis: Wischen")).toBeTruthy();
  });

  it("US-TAU-02 taking an answer back (Rückgängig) is no decision", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    await current();
    await press(/^Ablehnen:/);
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
    // The undo line is committed after the answer: wait for its button before the press.
    await userEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
    await screen.findByText("Karte 1 von 3");
    expect(decided).toHaveBeenCalledOnce();
  });
});
