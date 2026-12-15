// @vitest-environment jsdom
import type { Suggestion, SuggestionDeck } from "@pflanzendex/core";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UNDO_MS } from "@/shared/feedback/undo-row/use-undo";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { plain } from "@/shared/testing/plain-text";
import { hasOwnBorder, isPlain } from "@/shared/ui/button.roles";
import { renderInRouter as render } from "@/shared/testing/render-in-router/render-in-router";
import { DeckView } from "./deck-view";

// US-ENT-04, US-ENT-10, US-QS-32 (F-0231, F-0237): after a decision one result line stands under the card for the undo window,
// with its "Rückgängig"; the end line counts the wishes of the whole visit.

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const suggestion = (species: string, germanName: string | null = null): Suggestion => ({
  species,
  germanName,
  summary: "Ein Text.",
  summaryLanguage: "de",
  family: null,
  lightZone: null,
  difficulty: null,
  imageUrl: null,
  sourceUrl: null,
  attributes: {
    humidity: null,
    minTemperature: null,
    toxicToPets: null,
    growthSize: null,
    lightDescription: null,
  },
  reasons: ["Diese Art hast du noch nicht gefangen."],
  exploration: false,
});
const deckOf = (suggestions: Suggestion[], deck = 1): SuggestionDeck => ({
  deck,
  empty: null,
  zoneFilter: null,
  suggestions,
});
const two = () => deckOf([suggestion("Ficus lyrata", "Geigenfeige"), suggestion("Aloe vera")]);

function setup(deck = two()) {
  const onDecide = vi.fn(async (_s: string, decision: "yes" | "no") => ({
    ok: true as const,
    value: { decision, saved: true },
  }));
  const onUndo = vi.fn(async () => ({ ok: true as const, value: { undone: true } }));
  const view = render(
    <DeckView deck={deck} onDecide={onDecide} onUndo={onUndo} onNewDeck={() => undefined} />,
  );
  return { onDecide, onUndo, view };
}

/** The reserved line under the card, the one place of the result of a decision. */
const line = () => document.querySelector<HTMLElement>("[data-decision-line]");
const text = () => plain(line()?.textContent);
const undoButton = () => screen.queryByRole("button", { name: "Rückgängig" });
const decide = (name: "Wünschen" | "Kein Interesse" | "Später") =>
  userEvent.click(screen.getByRole("button", { name }));

describe("US-ENT-04 · US-QS-32 one result line after a decision (F-0231)", () => {
  it("US-ENT-04 after Wünschen the line says '{Name} auf der Wunschliste · Rückgängig' (the German name, upright)", async () => {
    setup();
    await decide("Wünschen");
    await screen.findByRole("heading", { name: "Aloe vera" });
    expect(text()).toBe("Geigenfeige auf der Wunschliste · Rückgängig");
    expect(line()?.querySelector("i")).toBeNull();
    expect(undoButton()).not.toBeNull();
  });

  it("US-ENT-04 after Kein Interesse the line says '{Name} verworfen · Rückgängig'", async () => {
    setup();
    await decide("Kein Interesse");
    await screen.findByRole("heading", { name: "Aloe vera" });
    expect(text()).toBe("Geigenfeige verworfen · Rückgängig");
    expect(undoButton()).not.toBeNull();
  });

  it("US-ENT-04 after Später the line says '{Name} übersprungen' and offers no Rückgängig, because nothing was written", async () => {
    const { onDecide } = setup();
    await decide("Später");
    await screen.findByRole("heading", { name: "Aloe vera" });
    expect(text()).toBe("Geigenfeige übersprungen");
    expect(undoButton()).toBeNull();
    expect(onDecide).not.toHaveBeenCalled();
  });

  it("US-ENT-04 SG-TYPE-06 without a German name the scientific name stands in italics", async () => {
    setup(deckOf([suggestion("Ficus lyrata"), suggestion("Aloe vera")]));
    await decide("Wünschen");
    await screen.findByRole("heading", { name: "Aloe vera" });
    expect(text()).toBe("Ficus lyrata auf der Wunschliste · Rückgängig");
    expect(line()?.querySelector("i")?.textContent).toBe("Ficus lyrata");
  });

  it("US-ENT-04 a German name equal to the scientific name counts as none (F-0067): italics again", async () => {
    setup(deckOf([suggestion("Ficus lyrata", "Ficus lyrata"), suggestion("Aloe vera")]));
    await decide("Später");
    await screen.findByRole("heading", { name: "Aloe vera" });
    expect(line()?.querySelector("i")?.textContent).toBe("Ficus lyrata");
  });

  it("US-ENT-04 the room of the line (three text lines, a long name wraps) is reserved before the first decision, so no card moves when it appears", async () => {
    setup();
    const before = line();
    expect(before).not.toBeNull();
    expect(before?.textContent).toBe("");
    expect(before?.className).toContain("min-h-[3lh]");
    await decide("Wünschen");
    await screen.findByRole("heading", { name: "Aloe vera" });
    // The same element holds the result: it was there, empty, and grows no new row.
    expect(line()).toBe(before);
    expect(line()?.className).toContain("min-h-[3lh]");
  });

  it("US-ENT-04 SG-TOUCH-01 issue 2769 item 4 the line keeps 4 px of room below it, so 8 px stay between the hit area of 'Rückgängig' and the decision buttons when the line wraps", () => {
    setup();
    // The hit area hangs 12 px past the last line; the column gap (8 px) and the row's top edge (9 px) leave 5 px, 4 px of room make 9 px.
    expect(line()?.className.split(" ")).toContain("mb-1");
    cleanup();
    setup(deckOf([suggestion("Ficus lyrata")]));
    expect(line()?.className.split(" ")).toContain("mb-1");
  });

  it("US-ENT-04 the line stands between the card and the decision row, and the stack and the row cannot cover it", async () => {
    setup();
    await decide("Wünschen");
    await screen.findByRole("heading", { name: "Aloe vera" });
    const row = screen.getByRole("button", { name: "Kein Interesse" }).parentElement?.parentElement;
    const card = screen.getByRole("article");
    expect(
      card.compareDocumentPosition(line() as Node) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(line()?.compareDocumentPosition(row as Node) ?? 0).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    // The decision row is z-10; the line lies above it and above the stack, in the flow, never sticky.
    expect(line()?.className).toContain("relative");
    expect(line()?.className).toContain("z-20");
    expect(row?.className).toContain("z-10");
  });

  it("US-ENT-04 SG-TOUCH-01 the Rückgängig of the line is a plain button of 44 px without a border", async () => {
    setup();
    await decide("Wünschen");
    await screen.findByRole("heading", { name: "Aloe vera" });
    const undo = undoButton() as HTMLElement;
    expect(undo.tagName).toBe("BUTTON");
    expect(undo.getAttribute("type")).toBe("button");
    expect(undo.className).toContain("min-h-[44px]");
    expect(undo.className).toContain("min-w-[44px]");
    expect(undo.className).toContain("focus-visible:ring-2");
    expect(isPlain(undo)).toBe(true);
    expect(hasOwnBorder(undo)).toBe(false);
  });

  it("US-ENT-04 a tap on Rückgängig of the line takes the decision back through the undo of the page and the card returns", async () => {
    const { onUndo } = setup();
    await decide("Wünschen");
    await userEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
    await screen.findByRole("heading", { name: "Geigenfeige" }).catch(() => undefined);
    await waitFor(() => expect(onUndo).toHaveBeenCalledExactlyOnceWith("Ficus lyrata"));
    expect(await screen.findByText("Karte 1 von 2")).toBeTruthy();
    expect(undoButton()).toBeNull();
    expect(text()).toBe("");
  });

  it("US-ENT-04 the next decision replaces the line, so only the last one can be taken back", async () => {
    setup(
      deckOf([suggestion("Ficus lyrata"), suggestion("Aloe vera"), suggestion("Hoya carnosa")]),
    );
    await decide("Wünschen");
    await screen.findByRole("heading", { name: "Aloe vera" });
    await decide("Kein Interesse");
    await screen.findByRole("heading", { name: "Hoya carnosa" });
    expect(text()).toBe("Aloe vera verworfen · Rückgängig");
    expect(screen.getAllByRole("button", { name: "Rückgängig" })).toHaveLength(1);
  });
});

describe("US-ENT-04 the end of the deck has no second Rückgängig (F-0231)", () => {
  it("US-ENT-04 at the end the result of the last card stands in the same line, the one Rückgängig, and no outline button", async () => {
    setup(deckOf([suggestion("Ficus lyrata", "Geigenfeige")]));
    await decide("Kein Interesse");
    await screen.findByRole("heading", { name: "Für heute durch" });
    expect(text()).toBe("Geigenfeige verworfen · Rückgängig");
    expect(screen.getAllByRole("button", { name: "Rückgängig" })).toHaveLength(1);
    expect(isPlain(undoButton() as HTMLElement)).toBe(true);
    // The line is part of the deck, not a full-width button of its own below the end card.
    expect(undoButton()?.closest("[data-decision-line]")).toBe(line());
  });

  it("US-ENT-10 Backspace still takes the last decision back at the end of the deck", async () => {
    const { onUndo } = setup(deckOf([suggestion("Ficus lyrata")]));
    await decide("Wünschen");
    const newDeck = await screen.findByRole("button", { name: "Neuer Stapel" });
    fireEvent.keyDown(newDeck, { key: "Backspace" });
    await waitFor(() => expect(onUndo).toHaveBeenCalledExactlyOnceWith("Ficus lyrata"));
  });
});

describe("US-ENT-04 the result stays 8 seconds (SG-FEED-03, UNDO_MS)", () => {
  /** The test clock runs on, so the waits of the test library still end; `advance` jumps the 8 s. */
  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it("US-ENT-04 the line and its Rückgängig go after the undo window, and the room stays", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup();
    const before = line();
    fireEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    await screen.findByRole("button", { name: "Rückgängig" });
    await advance(UNDO_MS - 500);
    expect(undoButton()).not.toBeNull();
    await advance(1000);
    expect(undoButton()).toBeNull();
    expect(text()).toBe("");
    expect(line()).toBe(before);
  });

  it("US-ENT-10 Backspace does nothing once the undo window is over, as the button is gone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { onUndo } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    await screen.findByRole("button", { name: "Rückgängig" });
    await advance(UNDO_MS + 500);
    fireEvent.keyDown(screen.getByRole("heading", { name: "Aloe vera" }), { key: "Backspace" });
    await advance(100);
    expect(onUndo).not.toHaveBeenCalled();
  });

  it("US-ENT-04 the line of a Später also goes after the window", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Später" }));
    await screen.findByRole("heading", { name: "Aloe vera" });
    expect(text()).toContain("übersprungen");
    await advance(UNDO_MS + 500);
    expect(text()).toBe("");
  });
});

describe("US-ENT-10 · US-QS-10 the keyboard path and the announcements of the result line", () => {
  it("US-ENT-10 the focus stays on the heading of the next card (SC 2.4.3); the line never takes it", async () => {
    setup();
    await decide("Wünschen");
    const next = await screen.findByRole("heading", { name: "Aloe vera" });
    await waitFor(() => expect(document.activeElement).toBe(next));
    expect(line()?.contains(document.activeElement)).toBe(false);
  });

  it("US-ENT-10 the Rückgängig is the next stop after the card and before the decision buttons, in the reading order", async () => {
    setup();
    await decide("Wünschen");
    await screen.findByRole("heading", { name: "Aloe vera" });
    const order = [
      screen.getByRole("button", { name: /^Mehr/ }),
      undoButton() as HTMLElement,
      screen.getByRole("button", { name: "Kein Interesse" }),
    ];
    for (const [a, b] of [
      [order[0], order[1]],
      [order[1], order[2]],
    ] as const)
      expect(a?.compareDocumentPosition(b as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("US-ENT-10 Enter and Space on the focused Rückgängig take the decision back", async () => {
    const { onUndo } = setup();
    await decide("Wünschen");
    const undo = await screen.findByRole("button", { name: "Rückgängig" });
    undo.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(onUndo).toHaveBeenCalledTimes(1));
  });

  it("US-ENT-10 · US-QS-10 the live region says the same words as the line: '{Name} auf der Wunschliste', '{Name} verworfen', '{Name} übersprungen'", async () => {
    const onDecide = vi.fn(async (_s: string, decision: "yes" | "no") => ({
      ok: true as const,
      value: { decision, saved: true },
    }));
    const onUndo = vi.fn(async () => ({ ok: true as const, value: { undone: true } }));
    const { container } = render(
      <AnnouncerProvider>
        <DeckView
          deck={deckOf([
            suggestion("Ficus lyrata", "Geigenfeige"),
            suggestion("Aloe vera"),
            suggestion("Hoya carnosa"),
          ])}
          onDecide={onDecide}
          onUndo={onUndo}
          onNewDeck={() => undefined}
        />
      </AnnouncerProvider>,
    );
    const region = () => container.querySelector("[aria-live='polite'].sr-only")?.textContent;
    await decide("Wünschen");
    await waitFor(() => expect(region()).toBe("Geigenfeige auf der Wunschliste"));
    await decide("Kein Interesse");
    await waitFor(() => expect(region()).toBe("Aloe vera verworfen"));
    await decide("Später");
    await waitFor(() => expect(region()).toBe("Hoya carnosa übersprungen"));
  });

  it("US-ENT-10 · US-QS-10 Rückgängig is still told after the take-back, once", async () => {
    const { container } = render(
      <AnnouncerProvider>
        <DeckView
          deck={two()}
          onDecide={async () => ({
            ok: true as const,
            value: { decision: "yes" as const, saved: true },
          })}
          onUndo={async () => ({ ok: true as const, value: { undone: true } })}
          onNewDeck={() => undefined}
        />
      </AnnouncerProvider>,
    );
    const region = () => container.querySelector("[aria-live='polite'].sr-only")?.textContent;
    await decide("Wünschen");
    await userEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
    await waitFor(() => expect(region()).toBe("Rückgängig: die Karte liegt wieder oben."));
  });
});

describe("US-ENT-01 the end line counts the wishes of the whole visit, across the decks (F-0237)", () => {
  const one = (species: string, deck: number) => deckOf([suggestion(species)], deck);
  const renderDeck = (deck: SuggestionDeck) => (
    <DeckView
      key={deck.deck}
      deck={deck}
      onDecide={async () => ({
        ok: true as const,
        value: { decision: "yes" as const, saved: true },
      })}
      onUndo={async () => ({ ok: true as const, value: { undone: true } })}
      onNewDeck={() => undefined}
    />
  );

  it("US-ENT-01 the second deck goes on counting where the first stopped; a new visit (deck 1) starts at 0", async () => {
    const { rerender } = render(renderDeck(one("Ficus lyrata", 1)));
    await decide("Wünschen");
    expect(await screen.findByText(/^1 neu auf der Wunschliste\./)).toBeTruthy();
    rerender(renderDeck(one("Aloe vera", 2)));
    await decide("Wünschen");
    expect(await screen.findByText(/^2 neu auf der Wunschliste\./)).toBeTruthy();
    // The keeper leaves and comes back: deck 1 is the start of a new visit.
    rerender(renderDeck(one("Hoya carnosa", 1)));
    await decide("Wünschen");
    expect(await screen.findByText(/^1 neu auf der Wunschliste\./)).toBeTruthy();
  });

  it("US-ENT-04 taking the last wish back lowers the count of the visit, and a Später adds none", async () => {
    const { rerender } = render(renderDeck(one("Ficus lyrata", 1)));
    await decide("Wünschen");
    await screen.findByText(/^1 neu auf der Wunschliste\./);
    rerender(renderDeck(deckOf([suggestion("Aloe vera"), suggestion("Hoya carnosa")], 2)));
    await decide("Später");
    await screen.findByRole("heading", { name: "Hoya carnosa" });
    await decide("Wünschen");
    expect(await screen.findByText(/^2 neu auf der Wunschliste\./)).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
    await screen.findByRole("heading", { name: "Hoya carnosa" });
    await decide("Später");
    expect(await screen.findByText(/^1 neu auf der Wunschliste\./)).toBeTruthy();
  });
});

describe("US-ENT-04 · P-10 a refused Rückgängig keeps the line, so the keeper can try again (F-0231)", () => {
  const NO_ANSWER = "Der Server ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.";
  const refusal = {
    ok: false as const,
    error: { code: "network.not_reachable", text: NO_ANSWER },
  };
  const undone = { ok: true as const, value: { undone: true } };

  function refusedOnce() {
    const onUndo = vi.fn().mockResolvedValueOnce(refusal).mockResolvedValue(undone);
    render(
      <DeckView
        deck={two()}
        onDecide={async () => ({
          ok: true as const,
          value: { decision: "yes" as const, saved: true },
        })}
        onUndo={onUndo}
        onNewDeck={() => undefined}
      />,
    );
    return onUndo;
  }

  it("US-ENT-04 after a refused Rückgängig the line and its button stay, the error shows, and the card stays where it is", async () => {
    refusedOnce();
    await decide("Wünschen");
    await userEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
    expect(await screen.findByText(NO_ANSWER)).toBeTruthy();
    expect(undoButton()).not.toBeNull();
    expect(text()).toBe("Geigenfeige auf der Wunschliste · Rückgängig");
    expect(screen.getByText("Karte 2 von 2")).toBeTruthy();
  });

  it("US-ENT-04 the second try after a refusal takes the decision back: the card returns, the error and the line go", async () => {
    const onUndo = refusedOnce();
    await decide("Wünschen");
    await userEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
    await screen.findByText(NO_ANSWER);
    await userEvent.click(screen.getByRole("button", { name: "Rückgängig" }));
    expect(await screen.findByText("Karte 1 von 2")).toBeTruthy();
    expect(onUndo).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(NO_ANSWER)).toBeNull();
    expect(undoButton()).toBeNull();
    expect(text()).toBe("");
  });

  it("US-ENT-10 Backspace tries again after a refusal, as the button does", async () => {
    const onUndo = refusedOnce();
    await decide("Wünschen");
    await userEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
    await screen.findByText(NO_ANSWER);
    fireEvent.keyDown(screen.getByRole("heading", { name: "Aloe vera" }), { key: "Backspace" });
    await waitFor(() => expect(onUndo).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Karte 1 von 2")).toBeTruthy();
  });

  it("US-ENT-04 a refusal does not stop the undo window: the line still goes after 8 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    refusedOnce();
    fireEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    fireEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
    await screen.findByText(NO_ANSWER);
    await act(() => vi.advanceTimersByTimeAsync(UNDO_MS + 500));
    expect(undoButton()).toBeNull();
    expect(text()).toBe("");
  });
});

describe("US-QS-32 · SG-FEED-05 the reserved room of the line follows the text size (200 %: a long result wraps to four lines)", () => {
  /** Runs `run` while the root text size reads `size`, as the keeper's setting gives it (WCAG 1.4.4). */
  const at = (size: string, run: () => void) => {
    const spy = vi
      .spyOn(window, "getComputedStyle")
      .mockReturnValue({ fontSize: size } as CSSStyleDeclaration);
    run();
    spy.mockRestore();
  };

  it("US-QS-32 at the normal text size the room is three lines, and at 200 % text four lines of the larger text, so the buttons do not move", () => {
    at("16px", () => setup());
    expect(line()?.className).toContain("min-h-[3lh]");
    expect(line()?.className).not.toContain("min-h-[4lh]");
    cleanup();
    at("32px", () => setup());
    expect(line()?.className).toContain("min-h-[4lh]");
    expect(line()?.className).not.toContain("min-h-[3lh]");
  });

  it("US-QS-32 a text size that is raised after the deck has mounted raises the room too, and back", () => {
    setup();
    expect(line()?.className).toContain("min-h-[3lh]");
    at("32px", () => act(() => void window.dispatchEvent(new Event("resize"))));
    expect(line()?.className).toContain("min-h-[4lh]");
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(line()?.className).toContain("min-h-[3lh]");
  });

  it("US-QS-32 the end card has the same room as the card, at 200 % text too", async () => {
    at("32px", () => setup(deckOf([suggestion("Ficus lyrata")])));
    await decide("Wünschen");
    await screen.findByRole("heading", { name: "Für heute durch" });
    expect(line()?.className).toContain("min-h-[4lh]");
  });
});
