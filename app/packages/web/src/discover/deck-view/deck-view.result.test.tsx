// @vitest-environment jsdom
import type { Suggestion } from "@pflanzendex/core";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { renderInRouter as render } from "@/shared/testing/render-in-router/render-in-router";
import {
  API,
  cardsNamed,
  stackServer,
  suggestion,
  token,
} from "../stack/stack-server.test-helpers";
import { DeckView } from "./deck-view";

// US-ENT-01, US-ENT-10, US-ENT-12 (issue 3316): a decision says its result to a screen reader, puts nothing over the next
// card, offers no undo, and the stack has no end and no summary card.

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ficus = () => suggestion("Ficus lyrata", { germanName: "Geigenfeige" });
const three = () => [ficus(), suggestion("Aloe vera"), suggestion("Hoya carnosa")];

async function setup(cards: Suggestion[] = three()) {
  const server = stackServer(cards);
  render(
    <section>
      <AnnouncerProvider>
        <DeckView api={API} token={token} />
      </AnnouncerProvider>
    </section>,
  );
  await screen.findByRole("article");
  return { server };
}

const region = () => document.querySelector("[aria-live='polite'].sr-only")?.textContent;
const next = (name: string) => screen.findByRole("heading", { name });
const decide = (name: "Wünschen" | "Kein Interesse" | "Später") =>
  userEvent.click(screen.getByRole("button", { name }));
const undo = () => screen.queryByRole("button", { name: "Rückgängig" });
/** The words of a result that a keeper could see, not the hidden live region. */
const seen = () =>
  screen
    .queryAllByText(/auf der Wunschliste|verworfen|übersprungen/)
    .filter((el) => el.closest(".sr-only") === null);

describe("US-ENT-01 · US-QS-10 a screen reader hears the result of each decision", () => {
  it("US-ENT-01 the polite live region says '{Name} auf der Wunschliste', '{Name} verworfen' and '{Name} übersprungen'", async () => {
    await setup();
    await decide("Wünschen");
    await waitFor(() => expect(region()).toBe("Geigenfeige auf der Wunschliste"));
    await decide("Kein Interesse");
    await waitFor(() => expect(region()).toBe("Aloe vera verworfen"));
    await decide("Später");
    await waitFor(() => expect(region()).toBe("Hoya carnosa übersprungen"));
  });

  it("US-ENT-01 without a German name, and with one equal to the scientific name, the scientific name is said", async () => {
    await setup([
      suggestion("Ficus lyrata", { germanName: "Ficus lyrata" }),
      suggestion("Aloe vera"),
    ]);
    await decide("Wünschen");
    await waitFor(() => expect(region()).toBe("Ficus lyrata auf der Wunschliste"));
  });
});

describe("US-ENT-01 nothing lies over the next card and there is no undo", () => {
  it.each(["Wünschen", "Kein Interesse", "Später"] as const)(
    "US-ENT-01 after %s no result line, no message and no 'Rückgängig' stands on or beside the next card",
    async (name) => {
      const { server } = await setup();
      await decide(name);
      await next("Aloe vera");
      await waitFor(() => expect(server.posts).toHaveLength(1));
      expect(document.querySelector("[data-decision-line]")).toBeNull();
      expect(seen()).toEqual([]);
      expect(undo()).toBeNull();
    },
  );

  it("US-ENT-01 with no card left there is no result line and no 'Rückgängig' below the empty state", async () => {
    await setup([ficus()]);
    await decide("Kein Interesse");
    await next(
      "Keine neuen Vorschläge: Du besitzt alle Arten des Katalogs oder hast dich schon entschieden.",
    );
    expect(seen()).toEqual([]);
    expect(undo()).toBeNull();
  });

  it("US-ENT-10 Backspace writes nothing, before and after a decision", async () => {
    const { server } = await setup();
    const press = (heading: string) =>
      fireEvent.keyDown(screen.getByRole("heading", { name: heading }), { key: "Backspace" });
    press("Geigenfeige");
    await decide("Wünschen");
    await next("Aloe vera");
    await waitFor(() => expect(server.posts).toHaveLength(1));
    press("Aloe vera");
    await new Promise((done) => setTimeout(done, 50));
    expect(server.undos).toEqual([]);
    expect(server.posts).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Aloe vera" })).toBeTruthy();
  });

  it("US-ENT-10 the focus stays on the heading of the next card (SC 2.4.3)", async () => {
    await setup();
    await decide("Wünschen");
    const heading = await next("Aloe vera");
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });
});

describe("US-ENT-12 the stack has no end and no summary card", { timeout: 30_000 }, () => {
  it("US-ENT-12 after more than 10 decisions in a row no summary card and no break card stands in the stack", async () => {
    const server = stackServer(cardsNamed(15));
    render(
      <section>
        <DeckView api={API} token={token} />
      </section>,
    );
    const name = (n: number) => `Art ${String(n).padStart(2, "0")}`;
    for (let n = 1; n <= 12; n++) {
      await next(name(n));
      fireEvent.click(screen.getByRole("button", { name: "Später" }));
    }
    await next(name(13));
    await waitFor(() => expect(server.posts).toHaveLength(12));
    expect(screen.queryByText(/angesehen/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Zur Wunschliste" })).toBeNull();
  });
});
