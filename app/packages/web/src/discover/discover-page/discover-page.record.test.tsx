// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { todayLocal } from "@/shared/data";
import { renderInRouter } from "@/shared/testing/render-in-router/render-in-router";
import { DECK_POSITION_KEY, saveDeckCards } from "@/shared/platform/browser/deck-position";
import { readDeckCards } from "@/shared/platform/browser/deck-position.cards";
import { API, cardsNamed, stackServer, token } from "../stack/stack-server.test-helpers";
import { DiscoverPage } from "./discover-page";

// US-ENT-12: the cards in hand are kept on this device, per account and day, so a reload shows the same card. The record
// itself (order, cut-off decision, sign-out) is covered by the tests of the stack; here what the page does with it.

const URL_OF_LIST = "/discover?view=suggestions";
const page = (account?: string) => (
  <DiscoverPage api={API} token={token} {...(account === undefined ? {} : { account })} />
);
/** A visit that starts anew: the page is mounted again with an empty cache, as after a reload. */
const visit = (account?: string) => renderInRouter(page(account), { url: URL_OF_LIST });
const front = (name: string) => screen.findByRole("heading", { name });
const later = () => userEvent.click(screen.getByRole("button", { name: "Später" }));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("US-ENT-12 a reload shows the same card", () => {
  it("US-ENT-12 a record of another day is not used: the stack is read anew", async () => {
    saveDeckCards("acc-1", "2000-01-01", cardsNamed(5).slice(3));
    stackServer(cardsNamed(5));
    visit("acc-1");
    expect(await front("Art 01")).toBeTruthy();
  });

  it("US-ENT-12 without an account nothing is kept or read on the device", async () => {
    saveDeckCards("acc-1", todayLocal(), cardsNamed(5).slice(3));
    stackServer(cardsNamed(5));
    visit();
    expect(await front("Art 01")).toBeTruthy();
    await later();
    await front("Art 02");
    expect(window.localStorage.length).toBe(1);
    expect(readDeckCards("acc-1", todayLocal())?.map((c) => c.species)).toEqual([
      "Art 04",
      "Art 05",
    ]);
  });

  it("US-ENT-12 an account id that arrives after the first render still opens at the card on the device", async () => {
    saveDeckCards("acc-1", todayLocal(), cardsNamed(5).slice(3));
    stackServer(cardsNamed(5));
    const view = visit();
    await front("Art 01");
    // No account yet: the record of the account stays as it was, and no other record appears.
    expect(window.localStorage.length).toBe(1);
    view.rerender(page("acc-1"));
    expect(await front("Art 04")).toBeTruthy();
  });

  it("US-ENT-12 · P-10 a device that cannot read or keep the cards shows the first card and the stack still works", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    stackServer(cardsNamed(5));
    visit("acc-1");
    expect(await front("Art 01")).toBeTruthy();
    await later();
    expect(await front("Art 02")).toBeTruthy();
  });

  it("US-ENT-12 once every card is decided the device keeps none", async () => {
    stackServer(cardsNamed(1));
    visit("acc-1");
    await front("Art 01");
    await userEvent.click(screen.getByRole("button", { name: "Kein Interesse" }));
    await screen.findByRole("heading", { name: /Keine neuen Vorschläge/ });
    await waitFor(() =>
      expect(window.localStorage.getItem(`${DECK_POSITION_KEY}.acc-1`)).toBeNull(),
    );
  });
});
