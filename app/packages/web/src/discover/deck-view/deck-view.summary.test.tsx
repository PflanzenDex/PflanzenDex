// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { errorText } from "@/shared/lib/error-text";
import { renderInRouter as render } from "@/shared/testing/render-in-router/render-in-router";
import {
  API,
  ALL_DECIDED,
  cardsNamed,
  drag,
  measuredCards,
  refusal,
  stackServer,
  token,
  type ServerOverrides,
} from "../stack/stack-server.test-helpers";
import { DeckView } from "./deck-view";

let unmeasure: () => void;
beforeEach(() => {
  unmeasure = measuredCards();
});
afterEach(() => {
  cleanup();
  unmeasure();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const button = (name: string) => screen.getByRole("button", { name });
const front = (name: string) => screen.findByRole("heading", { name });
const click = (name: string) => userEvent.click(button(name));
const name = (n: number) => `Art ${String(n).padStart(2, "0")}`;
const counts = (seen: number, saved: number) => `${seen} angesehen · ${saved} auf der Wunschliste`;

/** Ten decisions, `yes` of them "Wünschen" and the rest "Später"; the next card or the summary card is then in front. */
async function tenDecisions(yes: number) {
  for (let n = 1; n <= 10; n++) {
    await front(name(n));
    fireEvent.click(button(n <= yes ? "Wünschen" : "Später"));
  }
}

async function open(count = 15, over: ServerOverrides = {}) {
  const server = stackServer(cardsNamed(count), over);
  render(
    <section>
      <DeckView api={API} token={token} />
    </section>,
  );
  return server;
}

// Ten decisions, each with the moment of its stamp, take a few seconds.
describe("US-ENT-12 the summary card after ten decisions", { timeout: 30_000 }, () => {
  it("US-ENT-12 stands in front of the held cards with what was seen and saved, the link and 'Weiter', and takes the focus", async () => {
    await open();
    await tenDecisions(4);
    const title = await screen.findByRole("heading", { name: counts(10, 4) });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.getByRole("link", { name: "Zur Wunschliste" }).getAttribute("href")).toBe(
      "/collection?view=wishlist",
    );
    expect(button("Weiter")).toBeTruthy();
    for (const gone of ["Wünschen", "Kein Interesse", "Später"])
      expect(screen.queryByRole("button", { name: gone })).toBeNull();
    expect(screen.queryByRole("heading", { name: name(11) })).toBeNull();
    expect(document.querySelector('[data-level="1"] h2')?.textContent).toBe(name(11));
  });

  it("US-ENT-12 'Weiter' passes it, writes nothing and starts the count again", async () => {
    const server = await open(25);
    await tenDecisions(0);
    await screen.findByRole("button", { name: "Weiter" });
    await waitFor(() => expect(server.posts).toHaveLength(10));
    await click("Weiter");
    expect(await front(name(11))).toBeTruthy();
    expect(server.posts).toHaveLength(10);
    for (let n = 11; n <= 20; n++) {
      await front(name(n));
      fireEvent.click(button("Später"));
    }
    expect(await screen.findByRole("heading", { name: counts(10, 0) })).toBeTruthy();
  });

  // A vertical drag counts from the grip at the top of a card only; the rest of the card scrolls (US-ENT-01).
  it.each([
    ["to the left", "article", [-200, 0]],
    ["to the right", "article", [200, 0]],
    ["up from the grip", "[data-grip]", [0, -240]],
    ["down from the grip", "[data-grip]", [0, 240]],
  ] as const)("US-ENT-12 a swipe %s passes it and writes nothing", async (_, from, [dx, dy]) => {
    const server = await open();
    await tenDecisions(1);
    await screen.findByRole("button", { name: "Weiter" });
    await waitFor(() => expect(server.posts).toHaveLength(10));
    const card = screen.getByRole("article");
    const target = from === "article" ? card : (document.querySelector<HTMLElement>(from) ?? card);
    drag(target, dx, dy);
    expect(await front(name(11))).toBeTruthy();
    expect(server.posts).toHaveLength(10);
  });

  it("US-ENT-12 · US-ENT-10 an arrow key passes it and writes nothing", async () => {
    const server = await open();
    await tenDecisions(1);
    const title = await screen.findByRole("heading", { name: counts(10, 1) });
    await waitFor(() => expect(document.activeElement).toBe(title));
    await waitFor(() => expect(server.posts).toHaveLength(10));
    await userEvent.keyboard("{ArrowLeft}");
    expect(await front(name(11))).toBeTruthy();
    expect(server.posts).toHaveLength(10);
  });

  it("US-ENT-12 · P-10 a refused Rückgängig lies on it as its own card, and passing that leaves the summary card", async () => {
    await open(15, { undo: () => refusal(409, "discover.undo_changed") });
    await tenDecisions(10);
    const title = await screen.findByRole("heading", { name: counts(10, 10) });
    await click("Rückgängig");
    expect((await screen.findByRole("alert")).textContent).toBe(errorText("discover.undo_changed"));
    expect(title.closest("[inert]")).not.toBeNull();
    // One "Weiter": the refusal's, not the summary card's.
    expect(screen.getAllByRole("button", { name: "Weiter" })).toHaveLength(1);
    await click("Weiter");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(screen.getByRole("heading", { name: counts(10, 10) })).toBeTruthy();
    expect(button("Weiter")).toBeTruthy();
  });

  it("US-ENT-12 offline it can still be passed, for it writes nothing", async () => {
    await open();
    await tenDecisions(0);
    await screen.findByRole("button", { name: "Weiter" });
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    fireEvent(window, new Event("offline"));
    await click("Weiter");
    expect(await front(name(11))).toBeTruthy();
  });

  it("US-ENT-12 · US-ENT-04 'Rückgängig' of the tenth decision brings its card back over it, and the counts go down", async () => {
    const server = await open();
    await tenDecisions(10);
    await screen.findByRole("heading", { name: counts(10, 10) });
    await click("Rückgängig");
    expect(await front(name(10))).toBeTruthy();
    expect(server.undos).toEqual([name(10)]);
    await click("Später");
    expect(await screen.findByRole("heading", { name: counts(10, 9) })).toBeTruthy();
  });

  it("US-ENT-12 it never ends the stack: with no card left after it comes the empty state", async () => {
    await open(10);
    await tenDecisions(0);
    await screen.findByRole("button", { name: "Weiter" });
    expect(screen.queryByText(ALL_DECIDED.text)).toBeNull();
    await click("Weiter");
    expect(await screen.findByText(ALL_DECIDED.text)).toBeTruthy();
  });
});
