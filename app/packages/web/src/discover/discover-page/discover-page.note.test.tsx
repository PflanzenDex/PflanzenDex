// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeckNoteHost } from "@/shared/patterns/elements/swipe-card/deck-note";
import { renderInRouter as render } from "@/shared/testing/render-in-router/render-in-router";
import {
  API,
  drag,
  measuredCards,
  refusal,
  stackServer,
  suggestion,
  token,
} from "../stack/stack-server.test-helpers";
import { DiscoverPage } from "./discover-page";

// US-ENT-01 · US-ONB-07: the calm gesture note above the card stack of "Entdecken". The host is the app's wiring (`DeckNoteHost`,
// tested with its server in `app/flows`); here a stand-in host shows what the page does with the note and with a decided card.

const cards = () => [
  suggestion("Aspidistra elatior"),
  suggestion("Ficus lyrata"),
  suggestion("Aloe vera"),
];

/** A stand-in host: the note is a plain element, and `decided` counts the cards the page reports. */
function hostWith(decided: () => void, note: ReactNode = <p>Hinweis: Wischen</p>): DeckNoteHost {
  return (children) => children({ note, decided });
}

const open = (noteHost?: DeckNoteHost) =>
  render(<DiscoverPage api={API} token={token} {...(noteHost ? { noteHost } : {})} />);
const card = () => screen.findByRole("article");
const next = (name: string) => screen.findByRole("heading", { name });
/** The card in front has the one heading a screen reader reaches. */
const frontIs = (name: string) => screen.getByRole("heading", { name });

let unmeasure: () => void;
beforeEach(() => {
  unmeasure = measuredCards();
  stackServer(cards());
});
afterEach(() => {
  cleanup();
  unmeasure();
  vi.unstubAllGlobals();
});

describe("US-ENT-01 the gesture note stands above the card stack", () => {
  it("US-ENT-01 the note comes before the card and the decision row, and takes none of their places", async () => {
    open(hostWith(vi.fn()));
    const front = await card();
    const note = screen.getByText("Hinweis: Wischen");
    const row = screen.getByRole("button", { name: "Wünschen" });
    for (const later of [front, row])
      expect(note.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The three decision buttons and the card are all still there (the note covers none of them).
    for (const name of ["Kein Interesse", "Später", "Wünschen"])
      expect(screen.getByRole("button", { name })).toBeTruthy();
  });

  it("US-ENT-01 P-10 without a note (none due, no host, a failed load) the stack shows as before", async () => {
    open(hostWith(vi.fn(), null));
    expect(await card()).toBeTruthy();
    expect(screen.queryByText("Hinweis: Wischen")).toBeNull();
    cleanup();
    open();
    expect(await card()).toBeTruthy();
    expect(frontIs("Aspidistra elatior")).toBeTruthy();
  });

  it("US-ENT-01 the keys of the stack do not act on the note: an arrow on its close icon decides no card", async () => {
    const decided = vi.fn();
    open(hostWith(decided, <button type="button">Hinweis schließen</button>));
    await card();
    screen.getByRole("button", { name: "Hinweis schließen" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(frontIs("Aspidistra elatior")).toBeTruthy();
    expect(decided).not.toHaveBeenCalled();
  });
});

describe("US-ENT-01 the first decided card counts as the dismissal of the note", () => {
  it("US-ENT-01 a button decides: the page tells the host once the decision is saved", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    await card();
    await userEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
    expect(await next("Ficus lyrata")).toBeTruthy();
  });

  it("US-ENT-01 · US-ENT-12 Später decides too", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    await card();
    await userEvent.click(screen.getByRole("button", { name: "Später" }));
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
  });

  it("US-ENT-01 a swipe decides", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    drag(await card(), -140, 5);
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
    expect(await next("Ficus lyrata")).toBeTruthy();
  });

  it("US-ENT-01 NFR-13 a key decides: an arrow key on a button of the stack", async () => {
    const decided = vi.fn();
    open(hostWith(decided));
    await card();
    screen.getByRole("button", { name: "Kein Interesse" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(decided).toHaveBeenCalledOnce());
    expect(await next("Ficus lyrata")).toBeTruthy();
  });

  it("US-ENT-01 P-10 a refused write brings the card back and does not count: the note stays", async () => {
    stackServer(cards(), { decide: () => refusal(500, "server.unknown") });
    const decided = vi.fn();
    open(hostWith(decided));
    await card();
    await userEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(await screen.findByText(/Fehler aufgetreten/)).toBeTruthy();
    // The card is back, under the refusal card.
    expect(screen.getByRole("heading", { name: "Aspidistra elatior", hidden: true })).toBeTruthy();
    expect(decided).not.toHaveBeenCalled();
    expect(screen.getByText("Hinweis: Wischen")).toBeTruthy();
  });
});
