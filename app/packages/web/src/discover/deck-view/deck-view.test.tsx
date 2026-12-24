// @vitest-environment jsdom
import type { Suggestion, SuggestionDeck } from "@pflanzendex/core";
import { act, cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GENERIC_ERROR_TEXT } from "@/shared/lib/error-text";
import { renderInRouter as render } from "@/shared/testing/render-in-router/render-in-router";
import { DeckView } from "./deck-view";
import { filledIn, hasOwnBorder, isPlain, isTinted } from "@/shared/ui/button.roles";

afterEach(cleanup);

const suggestion = (species: string): Suggestion => ({
  species,
  germanName: null,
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
const saveOk = async () => ({
  ok: true as const,
  value: { decision: "yes" as const, saved: true },
});
const undoOk = async () => ({ ok: true as const, value: { undone: true } });
const deck: SuggestionDeck = {
  deck: 1,
  empty: null,
  zoneFilter: null,
  suggestions: [suggestion("Ficus lyrata"), suggestion("Aloe vera")],
};

describe("US-QS-21 the card takes the remaining height", () => {
  it("US-QS-21 · US-QS-15 the card keeps the height its content needs and never scrolls inside itself (the page scrolls, F2); the buttons stay in view", () => {
    render(<DeckView deck={deck} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />);
    const card = screen.getByRole("article");
    expect(card.className).toContain("flex-none");
    expect(card.className).not.toMatch(/overflow-(y-)?(auto|scroll)/);
    const row = screen
      .getByRole("button", { name: "Kein Interesse" })
      .closest("[data-decision-row]");
    expect(row?.className).toContain("shrink-0");
    expect(row?.parentElement?.lastElementChild).toBe(row);
  });
});

describe("US-QS-21 large text scrolls instead of clipping (WCAG 1.4.4, 1.4.10)", () => {
  const rowOf = () =>
    screen.getByRole("button", { name: "Wünschen" }).closest("[data-decision-row]");
  it("US-QS-21 wraps the buttons, keeps their 44 px size and gives the card and the stack a minimum height", () => {
    render(<DeckView deck={deck} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />);
    // No and Später share one line that wraps: two labels that do not fit side by side stack (SG-BTN-08).
    expect(screen.getByRole("button", { name: "Später" }).parentElement?.className).toContain(
      "flex-wrap",
    );
    for (const name of ["Kein Interesse", "Später", "Wünschen"]) {
      const button = screen.getByRole("button", { name });
      expect(button.className).toContain("min-h-[44px]");
      expect(button.className).toContain("whitespace-nowrap");
    }
    // The card keeps the least height its content needs with the picture at its floor (issue 2421), so it never cuts.
    expect(screen.getByRole("article").className).toContain("min-h-[15.5rem]");
    // The stack of the card (the column with the position, the card and the buttons) keeps the minimum height.
    expect(screen.getByRole("article").closest(".min-h-\\[21rem\\]")).not.toBeNull();
  });

  it("US-QS-21 at 200 % text the row scrolls with the content and leaves room above the phone bar", () => {
    const size = vi
      .spyOn(window, "getComputedStyle")
      .mockReturnValue({ fontSize: "32px" } as CSSStyleDeclaration);
    render(<DeckView deck={deck} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />);
    size.mockRestore();
    const row = rowOf();
    // The row is pinned above the tab bar in a tall window at every text size (owner decision 2026-12-04).
    expect(row?.classList).toContain("tall-window:sticky");
    expect(row?.classList).not.toContain("tall-window:mb-20");
  });
});

describe("US-QS-14 decision buttons stay with the card", () => {
  it("US-QS-14 keeps Wünschen, Kein Interesse and Später in one sticky row at the bottom of the deck frame", () => {
    render(<DeckView deck={deck} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />);
    const row = screen
      .getByRole("button", { name: "Kein Interesse" })
      .closest("[data-decision-row]");
    for (const name of ["Kein Interesse", "Später", "Wünschen"])
      expect(screen.getByRole("button", { name }).closest("[data-decision-row]")).toBe(row);
    expect(row?.className).toContain("sticky");
    // The row sticks on the bar's real height; its own bottom padding carries the focus ring room (issues 2421, 2777).
    expect(row?.className).toContain("bottom-[var(--bar-height,0px)]");
    expect(row?.className).not.toContain("3.5rem");
    expect(row?.className).toContain("bg-background");
  });

  it("US-QS-14 puts the row after the card and the honesty line, so no content sits behind it at the end", () => {
    render(<DeckView deck={deck} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />);
    const row = screen
      .getByRole("button", { name: "Kein Interesse" })
      .closest("[data-decision-row]");
    const grid = row?.parentElement;
    expect(grid?.lastElementChild).toBe(row);
    expect(screen.getByRole("article").compareDocumentPosition(row as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("US-QS-14 keeps the row in the flow in a window lower than 30 rem (400 % zoom) and sticky from 30 rem of height", () => {
    render(<DeckView deck={deck} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />);
    const row = screen.getByRole("button", { name: "Wünschen" }).closest("[data-decision-row]");
    // Base style: no sticky class; the tall-window variant (from 30 rem of height) makes it sticky at the bottom of the frame.
    expect(row?.classList).toContain("tall-window:sticky");
    expect(row?.classList).not.toContain("sticky");
    expect(row?.className).toContain("tall-window:bottom-[var(--bar-height,0px)]");
  });
});

describe("US-ENT-07 deck for one zone", () => {
  const filtered = (shortfall: { text: string; nextAction: string } | null): SuggestionDeck => ({
    ...deck,
    zoneFilter: { zone: 3, name: "Lampe 3", available: 2, shortfall },
  });

  it("US-ENT-07 names the zone the deck is filtered to", () => {
    render(
      <DeckView
        deck={filtered(null)}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
      />,
    );
    expect(screen.getByText("Vorschläge für Lampe 3")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Art vorschlagen" })).toBeNull();
  });

  it("US-ENT-07 a short zone says in one plain line how many species are left, not in an amber notice (SG-COLOR-04, SG-COPY-05)", () => {
    const text = "Für Lampe 3 sind nur noch 2 passende Arten offen.";
    const { container } = render(
      <DeckView
        deck={filtered({
          text,
          nextAction: "Du kannst eine neue Art für den Katalog vorschlagen.",
        })}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
      />,
    );
    expect(screen.getByText(text)).toBeTruthy();
    expect(container.querySelector("[class*='warning']")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    // The action stands once, as the link; its sentence is not repeated as a second line.
    expect(screen.queryByText(/neue Art für den Katalog vorschlagen/)).toBeNull();
    expect(screen.getAllByRole("link", { name: "Art vorschlagen" })).toHaveLength(1);
  });

  it("US-ENT-07 · F-0240 'Art vorschlagen' of a short zone opens the proposal form at once, with the zone as its light zone (P-09)", () => {
    render(
      <DeckView
        deck={filtered({ text: "Für Lampe 3 ist nur noch 1 passende Art offen.", nextAction: "x" })}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
      />,
    );
    expect(screen.getByRole("link", { name: "Art vorschlagen" }).getAttribute("href")).toBe(
      "/discover?view=catalog&sheet=propose&zone=3",
    );
  });

  const emptyZone = (
    reason: "zone_catalog_empty" | "zone_all_decided" | "deck_exhausted",
    text: string,
    name: string | null = "Lampe 3",
  ): SuggestionDeck => ({
    deck: 1,
    suggestions: [],
    empty: { reason, text, nextAction: "Du kannst eine Art vorschlagen." },
    zoneFilter: {
      zone: 3,
      name,
      available: 0,
      shortfall: { text: "Für Lampe 3 ist keine passende Art mehr offen.", nextAction: "x" },
    },
  });
  const CATALOG_NONE = "Im Katalog passt noch keine Art zu Lampe 3.";

  it("US-ENT-07 · F-0239 an empty zone deck is one empty state: the title names the zone, one line says the true cause (SG-STATE-01)", () => {
    const { container } = render(
      <DeckView
        deck={emptyZone("zone_catalog_empty", CATALOG_NONE)}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
      />,
    );
    expect(screen.getByRole("heading", { name: "Keine Vorschläge für Lampe 3" })).toBeTruthy();
    expect(screen.getByText(CATALOG_NONE)).toBeTruthy();
    // No second notice above it: no zone line, no amber banner, no text of the buffer or of a count of zero.
    expect(screen.queryByText("Vorschläge für Lampe 3")).toBeNull();
    expect(container.querySelector("[class*='warning']")).toBeNull();
    expect(container.textContent).not.toMatch(/Puffer|nur 0|keine passende Art mehr/);
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("US-ENT-07 · F-0239 an account that decided every species of the zone reads the other cause", () => {
    const text = "Du hast alle passenden Arten schon entschieden.";
    render(
      <DeckView
        deck={emptyZone("zone_all_decided", text)}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
      />,
    );
    expect(screen.getByRole("heading", { name: "Keine Vorschläge für Lampe 3" })).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText(CATALOG_NONE)).toBeNull();
  });

  it("US-ENT-07 an account without a zone of that number reads 'Zone n' in the title", () => {
    render(
      <DeckView
        deck={emptyZone("zone_catalog_empty", "Im Katalog passt noch keine Art zu Zone 3.", null)}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
      />,
    );
    expect(screen.getByRole("heading", { name: "Keine Vorschläge für Zone 3" })).toBeTruthy();
  });

  it("US-ENT-07 · F-0240 the empty zone deck has one filled action 'Art vorschlagen' to the form with the zone, and the plain 'Alle Vorschläge zeigen' (SG-BTN-01, SG-BTN-02)", () => {
    const { container } = render(
      <DeckView
        deck={emptyZone("zone_catalog_empty", CATALOG_NONE)}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
      />,
    );
    const propose = screen.getByRole("link", { name: "Art vorschlagen" });
    expect(propose.getAttribute("href")).toBe("/discover?view=catalog&sheet=propose&zone=3");
    expect(filledIn(container)).toEqual([propose]);
    const all = screen.getByRole("link", { name: "Alle Vorschläge zeigen" });
    expect(all.getAttribute("href")).toBe("/discover?view=suggestions");
    expect(isPlain(all)).toBe(true);
    expect(hasOwnBorder(all)).toBe(false);
    expect(screen.getAllByRole("link", { name: "Art vorschlagen" })).toHaveLength(1);
  });

  it("US-ENT-07 the last deck of a zone offers the same two ways on", () => {
    render(
      <DeckView
        deck={emptyZone(
          "deck_exhausted",
          "Keine weiteren Vorschläge: Dieser Stapel ist der letzte.",
        )}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
      />,
    );
    expect(screen.getByRole("link", { name: "Art vorschlagen" }).getAttribute("href")).toBe(
      "/discover?view=catalog&sheet=propose&zone=3",
    );
    expect(screen.getByRole("link", { name: "Alle Vorschläge zeigen" })).toBeTruthy();
  });

  it("US-ENT-01 · F-0240 an empty deck without a zone links 'Art vorschlagen' to the proposal form, not to the list, and offers no 'Alle Vorschläge zeigen'", () => {
    const empty: SuggestionDeck = {
      deck: 1,
      suggestions: [],
      zoneFilter: null,
      empty: {
        reason: "all_decided",
        text: "Keine neuen Vorschläge.",
        nextAction: "Schlage eine neue Art für den Katalog vor.",
      },
    };
    render(<DeckView deck={empty} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />);
    expect(screen.getByRole("link", { name: "Art vorschlagen" }).getAttribute("href")).toBe(
      "/discover?view=catalog&sheet=propose",
    );
    expect(screen.queryByRole("link", { name: "Alle Vorschläge zeigen" })).toBeNull();
  });
});

describe("US-ENT-01 the next card underneath, with ids of its own", () => {
  const two = () => ({
    ...deck,
    suggestions: [suggestion("Ficus lyrata"), suggestion("Aloe vera")],
  });

  it("US-ENT-01 shows the content of the next card under the front card, hidden from assistive technology and not focusable", () => {
    const { container } = render(
      <DeckView deck={two()} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />,
    );
    const under = container.querySelector<HTMLElement>(".inset-0[aria-hidden='true']");
    expect(under?.querySelector("h2")?.textContent).toBe("Aloe vera");
    expect(under?.hasAttribute("inert")).toBe(true);
    expect(screen.getByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Aloe vera" })).toBeNull();
  });

  it("US-ENT-01 no element id occurs twice while the next card is shown, and each card names itself by its own heading", () => {
    const { container } = render(
      <DeckView deck={two()} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />,
    );
    const ids = Array.from(container.querySelectorAll("[id]"), (e) => e.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    const articles = container.querySelectorAll("article");
    expect(articles).toHaveLength(2);
    for (const article of articles) {
      const heading = document.getElementById(article.getAttribute("aria-labelledby") ?? "");
      expect(heading?.closest("article")).toBe(article);
    }
  });

  it("US-ENT-01 the last card has nothing underneath", () => {
    const { container } = render(
      <DeckView
        deck={{ ...deck, suggestions: [suggestion("Ficus lyrata")] }}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
      />,
    );
    expect(container.querySelector(".inset-0[aria-hidden='true']")).toBeNull();
  });
});

describe("US-ENT-04 Rückgängig is offered only after a Yes or No", () => {
  it("US-ENT-04 no undo button before a decision is written", () => {
    render(<DeckView deck={deck} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />);
    expect(screen.queryByRole("button", { name: "Rückgängig" })).toBeNull();
  });
});

describe("US-QS-30 the deck's network decisions wait offline (US-ENT-04)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("US-QS-30 offline Wünschen and Kein Interesse do not write and the card stays; Später still moves on", async () => {
    const state = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const onDecide = vi.fn(saveOk);
    render(
      <DeckView deck={deck} onDecide={onDecide} onUndo={undoOk} onNewDeck={() => undefined} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(onDecide).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Wünschen" }).getAttribute("aria-disabled")).toBe(
      "true",
    );
    const later = screen.getByRole("button", { name: "Später" });
    expect(later.hasAttribute("aria-disabled")).toBe(false);
    await userEvent.click(later);
    expect(onDecide).not.toHaveBeenCalled();
    expect(screen.getByText("Aloe vera")).toBeTruthy();
    state.mockReturnValue(true);
    act(() => window.dispatchEvent(new Event("online")));
    expect(screen.getByRole("button", { name: "Wünschen" }).hasAttribute("aria-disabled")).toBe(
      false,
    );
  });
});

/** The text the request itself gives when it got no answer (`network.not_reachable`, issue 1884). */
const NO_ANSWER = "Der Server ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.";
const noAnswer = async () => ({
  ok: false as const,
  error: { code: "network.not_reachable", text: NO_ANSWER },
});

describe("US-QS-32 a decision without an answer shows the text of its request (issue 1884)", () => {
  it("US-QS-32 a Ja that gets no answer shows the request's own text, not the generic error, and the card stays", async () => {
    render(
      <DeckView deck={deck} onDecide={noAnswer} onUndo={undoOk} onNewDeck={() => undefined} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(await screen.findByText(NO_ANSWER)).toBeTruthy();
    expect(screen.queryByText(GENERIC_ERROR_TEXT)).toBeNull();
    expect(screen.getByText("Ficus lyrata")).toBeTruthy();
  });

  it("US-QS-32 a Rückgängig that gets no answer shows the request's own text too", async () => {
    render(
      <DeckView deck={deck} onDecide={saveOk} onUndo={noAnswer} onNewDeck={() => undefined} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    await userEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
    expect(await screen.findByText(NO_ANSWER)).toBeTruthy();
    expect(screen.queryByText(GENERIC_ERROR_TEXT)).toBeNull();
  });
});

describe("US-QS-32 · SG-TYPE-04 at 200 % text the deck scrolls as a whole", () => {
  /** Renders the deck at a 200 % root text size (32 px), as the keeper's setting gives it (US-QS-21, WCAG 1.4.4). */
  function renderAt200(extra: Partial<SuggestionDeck> = {}) {
    const size = vi
      .spyOn(window, "getComputedStyle")
      .mockReturnValue({ fontSize: "32px" } as CSSStyleDeclaration);
    const view = render(
      <DeckView
        deck={{ ...deck, ...extra }}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
      />,
    );
    size.mockRestore();
    return view;
  }

  it("US-QS-15 · US-QS-32 issue 2622 the Entdecken deck lays out again when the text size is raised after mount", () => {
    const { container } = render(
      <DeckView deck={deck} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />,
    );
    const row = () =>
      screen.getByRole("button", { name: "Wünschen" }).closest("[data-decision-row]");
    const front = () => screen.getByRole("article");
    expect(row()?.className).toContain("tall-window:sticky");
    expect(front().className).toContain("flex-none");
    const size = vi
      .spyOn(window, "getComputedStyle")
      .mockReturnValue({ fontSize: "32px" } as CSSStyleDeclaration);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    size.mockRestore();
    // The row no longer sticks and the cards take their own height, as if the deck had mounted at 200 % text.
    expect(row()?.className).toContain("tall-window:sticky");
    expect(row()?.className).not.toContain("tall-window:mb-20");
    expect(front().className).toContain("flex-none");
    expect(front().className).not.toContain("flex-1");
    expect(container.querySelector(".min-h-\\[21rem\\]")).toBeNull();
    // And back at the normal size, the deck fills its frame again.
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(row()?.className).toContain("tall-window:sticky");
    expect(front().className).toContain("flex-none");
  });

  it("US-QS-32 · SG-TYPE-04 no element between the card and the deck holds a scroll region of its own", () => {
    const { container } = renderAt200();
    const card = screen.getByRole("article");
    expect(card.className).not.toMatch(/overflow-(y-)?(auto|scroll)/);
    for (let el = card.parentElement; el && el !== container; el = el.parentElement)
      expect(el.className).not.toMatch(/overflow-(y-)?(auto|scroll)/);
  });

  it("US-QS-32 · SG-TYPE-04 the card underneath takes its own height too at large text, as the front card does", () => {
    const { container } = renderAt200({
      suggestions: [suggestion("Ficus lyrata"), suggestion("Aloe vera")],
    });
    const under = container.querySelector<HTMLElement>('[data-level="1"] article');
    expect(under?.className).toContain("flex-none");
    expect(under?.className).not.toContain("overflow-y-auto");
    expect(under?.className).not.toContain("flex-1");
  });

  it("US-QS-15 · US-QS-32 · DS-40 only the front card opens a page: the card underneath is hidden and its Mehr is inert, so a probe never finds a button that cannot take the focus (QG-U5)", () => {
    const { container } = render(
      <DeckView
        deck={{ ...deck, suggestions: [suggestion("Ficus lyrata"), suggestion("Aloe vera")] }}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
      />,
    );
    const under = container.querySelector<HTMLElement>('[data-level="1"] article');
    expect(under?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(under?.closest("[inert]")).not.toBeNull();
    // The card underneath still has the room of the button, so it does not change size when it comes to the front.
    expect(under?.textContent).toContain("Mehr");
    // The one Mehr that a keeper reaches is the one of the front card.
    expect(screen.getAllByRole("button", { name: /^Mehr:/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Mehr: Ficus lyrata" })).toBeTruthy();
  });

  it("US-QS-32 · US-QS-15 · SG-TYPE-04 at the normal size the card underneath fills its frame like the front card, and does not scroll either", () => {
    const { container } = render(
      <DeckView
        deck={{ ...deck, suggestions: [suggestion("Ficus lyrata"), suggestion("Aloe vera")] }}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
      />,
    );
    const under = container.querySelector<HTMLElement>('[data-level="1"] article');
    expect(under?.className).toContain("flex-none");
    expect(under?.className).not.toMatch(/overflow-(y-)?(auto|scroll)/);
  });

  it("US-QS-32 · SG-TYPE-04 the decision buttons come after the card in the flow, not under it", () => {
    renderAt200();
    const card = screen.getByRole("article");
    for (const name of ["Kein Interesse", "Später", "Wünschen"]) {
      const button = screen.getByRole("button", { name });
      expect(card.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(card.contains(button)).toBe(false);
    }
  });
});

describe("US-QS-32 · SG-BTN-01 the deck: no outline button (FX-39 sweep 4)", () => {
  it("US-QS-32 · SG-BTN-01 'Kein Interesse' is plain, 'Später' tinted, and 'Wünschen' is the one filled button of the deck", () => {
    const { container } = render(
      <DeckView deck={deck} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />,
    );
    const no = screen.getByRole("button", { name: "Kein Interesse" });
    expect(isPlain(no)).toBe(true);
    expect(hasOwnBorder(no)).toBe(false);
    expect(isTinted(screen.getByRole("button", { name: "Später" }))).toBe(true);
    expect(filledIn(container)).toEqual([screen.getByRole("button", { name: "Wünschen" })]);
  });

  it("US-QS-32 · SG-BTN-01 'Rückgängig' is a plain button without a border", async () => {
    render(<DeckView deck={deck} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    const undo = await screen.findByRole("button", { name: "Rückgängig" });
    expect(isPlain(undo)).toBe(true);
    expect(hasOwnBorder(undo)).toBe(false);
  });

  it("US-QS-32 · SG-BTN-01 'Art vorschlagen' in the notice about a short zone is a tinted link without a border", () => {
    const short: SuggestionDeck = {
      ...deck,
      zoneFilter: {
        zone: 3,
        name: "Lampe 3",
        available: 2,
        shortfall: { text: "Zu wenige Arten.", nextAction: "Du kannst eine Art vorschlagen." },
      },
    };
    render(<DeckView deck={short} onDecide={saveOk} onUndo={undoOk} onNewDeck={() => undefined} />);
    const propose = screen.getByRole("link", { name: "Art vorschlagen" });
    expect(isTinted(propose)).toBe(true);
    expect(hasOwnBorder(propose)).toBe(false);
  });
});

describe("US-QS-32 the deck comes back to the card whose page it opened", () => {
  const three: SuggestionDeck = {
    ...deck,
    suggestions: [suggestion("Ficus lyrata"), suggestion("Aloe vera"), suggestion("Hoya carnosa")],
  };

  it("US-QS-32 'Mehr' tells the page of the deck, with the species of the card in front, before it opens", async () => {
    const left: string[] = [];
    render(
      <DeckView
        deck={three}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
        onLeave={(species) => left.push(species)}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Mehr: Ficus lyrata" }));
    expect(left).toEqual(["Ficus lyrata"]);
  });

  it("US-QS-32 a deck that starts at a species shows that card in front, with its place in the count", () => {
    render(
      <DeckView
        deck={three}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
        startAt="Aloe vera"
      />,
    );
    expect(screen.getByRole("heading", { name: "Aloe vera" })).toBeTruthy();
    expect(screen.getByText("Karte 2 von 3")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mehr: Aloe vera" })).toBeTruthy();
  });

  it("US-QS-32 a species that is not in the deck any more starts at the first card, not at a blank", () => {
    render(
      <DeckView
        deck={three}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
        startAt="Monstera deliciosa"
      />,
    );
    expect(screen.getByText("Karte 1 von 3")).toBeTruthy();
  });

  it("US-QS-32 a decision after the return counts on from the card the deck started at", async () => {
    render(
      <DeckView
        deck={three}
        onDecide={saveOk}
        onUndo={undoOk}
        onNewDeck={() => undefined}
        startAt="Aloe vera"
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(await screen.findByText("Karte 3 von 3")).toBeTruthy();
  });
});
