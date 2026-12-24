// @vitest-environment jsdom
import type { NoSuggestions, ZoneFilter } from "@pflanzendex/core";
import { act, cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GENERIC_ERROR_TEXT } from "@/shared/lib/error-text";
import { renderInRouter as render } from "@/shared/testing/render-in-router/render-in-router";
import { filledIn, hasOwnBorder, isPlain, isTinted } from "@/shared/ui/button.roles";
import {
  API,
  ALL_DECIDED,
  cardsNamed,
  stackServer,
  suggestion,
  token,
  type ServerOverrides,
} from "../stack/stack-server.test-helpers";
import { DeckView } from "./deck-view";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const TWO = [suggestion("Ficus lyrata"), suggestion("Aloe vera")];
const view = <DeckView api={API} token={token} />;

/** Renders the stack over a server with these cards and waits for the first card. */
async function deck(cards = TWO, over: ServerOverrides = {}) {
  const server = stackServer(cards, over);
  const rendered = render(view);
  await screen.findByRole("article");
  return { server, ...rendered };
}

const button = (name: string) => screen.getByRole("button", { name });
const decisionRow = (name = "Wünschen") => button(name).closest("[data-decision-row]");
const under = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[data-level="1"] article');

/** A text size of 32 px at the root, as the keeper's setting gives it (US-QS-21, WCAG 1.4.4). */
const largeRoot = () =>
  vi.spyOn(window, "getComputedStyle").mockReturnValue({ fontSize: "32px" } as CSSStyleDeclaration);

describe("US-QS-21 the card takes the remaining height", () => {
  it("US-QS-21 · US-QS-15 the card keeps the height its content needs and never scrolls inside itself (the page scrolls, F2); the buttons stay in view", async () => {
    await deck();
    const card = screen.getByRole("article");
    expect(card.className).toContain("flex-none");
    expect(card.className).not.toMatch(/overflow-(y-)?(auto|scroll)/);
    const row = decisionRow("Kein Interesse");
    expect(row?.className).toContain("shrink-0");
    expect(row?.parentElement?.lastElementChild).toBe(row);
  });

  it("US-QS-21 wraps the buttons, keeps their 44 px size and gives the card and the stack a minimum height", async () => {
    await deck();
    // No and Später share one line that wraps: two labels that do not fit side by side stack (SG-BTN-08).
    expect(button("Später").parentElement?.className).toContain("flex-wrap");
    for (const name of ["Kein Interesse", "Später", "Wünschen"]) {
      expect(button(name).className).toContain("min-h-[44px]");
      expect(button(name).className).toContain("whitespace-nowrap");
    }
    // The card keeps the least height its content needs with the picture at its floor (issue 2421), so it never cuts.
    expect(screen.getByRole("article").className).toContain("min-h-[15.5rem]");
    expect(screen.getByRole("article").closest(".min-h-\\[21rem\\]")).not.toBeNull();
  });

  it("US-QS-21 at 200 % text the row scrolls with the content and leaves room above the phone bar", async () => {
    const size = largeRoot();
    await deck();
    size.mockRestore();
    // The row is pinned above the tab bar in a tall window at every text size (owner decision 2026-12-04).
    expect(decisionRow()?.classList).toContain("tall-window:sticky");
    expect(decisionRow()?.classList).not.toContain("tall-window:mb-20");
  });
});

describe("US-QS-14 decision buttons stay with the card", () => {
  it("US-QS-14 keeps Wünschen, Kein Interesse and Später in one sticky row at the bottom of the deck frame", async () => {
    await deck();
    const row = decisionRow("Kein Interesse");
    for (const name of ["Kein Interesse", "Später", "Wünschen"])
      expect(decisionRow(name)).toBe(row);
    expect(row?.className).toContain("sticky");
    // The row sticks on the bar's real height; its own bottom padding carries the focus ring room (issues 2421, 2777).
    expect(row?.className).toContain("bottom-[var(--bar-height,0px)]");
    expect(row?.className).not.toContain("3.5rem");
    expect(row?.className).toContain("bg-background");
  });

  it("US-QS-14 puts the row after the card and the honesty line, so no content sits behind it at the end", async () => {
    await deck();
    const row = decisionRow("Kein Interesse");
    expect(row?.parentElement?.lastElementChild).toBe(row);
    expect(screen.getByRole("article").compareDocumentPosition(row as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("US-QS-14 keeps the row in the flow in a window lower than 30 rem (400 % zoom) and sticky from 30 rem of height", async () => {
    await deck();
    const row = decisionRow();
    expect(row?.classList).toContain("tall-window:sticky");
    expect(row?.classList).not.toContain("sticky");
    expect(row?.className).toContain("tall-window:bottom-[var(--bar-height,0px)]");
  });
});

describe("US-ENT-07 · US-ENT-12 the stack of one zone", () => {
  const zoned = (shortfall: ZoneFilter["shortfall"]): ZoneFilter => ({
    zone: 3,
    name: "Lampe 3",
    available: 2,
    shortfall,
  });

  it("US-ENT-07 · US-ENT-12 reads the stream of the zone and names the zone", async () => {
    const server = stackServer(TWO, { zoneFilter: zoned(null) });
    render(<DeckView api={API} token={token} zone={3} />);
    expect(await screen.findByText("Vorschläge für Lampe 3")).toBeTruthy();
    expect(server.reads[0]?.searchParams.get("zone")).toBe("3");
    expect(screen.queryByRole("link", { name: "Art vorschlagen" })).toBeNull();
  });

  it("US-ENT-07 a short zone says in one plain line how many species are left, not in an amber notice (SG-COLOR-04, SG-COPY-05)", async () => {
    const text = "Für Lampe 3 sind nur noch 2 passende Arten offen.";
    const shortfall = { text, nextAction: "Du kannst eine neue Art für den Katalog vorschlagen." };
    const { container } = await deck(TWO, { zoneFilter: zoned(shortfall) });
    expect(screen.getByText(text)).toBeTruthy();
    expect(container.querySelector("[class*='warning']")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    // The action stands once, as the link; its sentence is not repeated as a second line.
    expect(screen.queryByText(/neue Art für den Katalog vorschlagen/)).toBeNull();
    expect(screen.getAllByRole("link", { name: "Art vorschlagen" })).toHaveLength(1);
  });

  it("US-ENT-07 · F-0240 'Art vorschlagen' of a short zone opens the proposal form at once, with the zone as its light zone (P-09)", async () => {
    const shortfall = { text: "Für Lampe 3 ist nur noch 1 passende Art offen.", nextAction: "x" };
    await deck(TWO, { zoneFilter: zoned(shortfall) });
    const propose = screen.getByRole("link", { name: "Art vorschlagen" });
    expect(propose.getAttribute("href")).toBe("/discover?view=catalog&sheet=propose&zone=3");
    expect(isTinted(propose)).toBe(true);
    expect(hasOwnBorder(propose)).toBe(false);
  });

  const CATALOG_NONE = "Im Katalog passt noch keine Art zu Lampe 3.";
  async function emptyZone(
    reason: NoSuggestions["reason"],
    text: string,
    name: string | null = "Lampe 3",
  ) {
    stackServer([], {
      empty: { reason, text, nextAction: "Du kannst eine Art vorschlagen." },
      zoneFilter: {
        zone: 3,
        name,
        available: 0,
        shortfall: { text: "Für Lampe 3 ist keine passende Art mehr offen.", nextAction: "x" },
      },
    });
    const rendered = render(<DeckView api={API} token={token} zone={3} />);
    await screen.findByRole("heading");
    return rendered;
  }

  it("US-ENT-07 · F-0239 an empty zone is one empty state: the title names the zone, one line says the true cause (SG-STATE-01)", async () => {
    const { container } = await emptyZone("zone_catalog_empty", CATALOG_NONE);
    expect(screen.getByRole("heading", { name: "Keine Vorschläge für Lampe 3" })).toBeTruthy();
    expect(screen.getByText(CATALOG_NONE)).toBeTruthy();
    // No second notice above it: no zone line, no amber banner, no text of the buffer or of a count of zero.
    expect(screen.queryByText("Vorschläge für Lampe 3")).toBeNull();
    expect(container.querySelector("[class*='warning']")).toBeNull();
    expect(container.textContent).not.toMatch(/Puffer|nur 0|keine passende Art mehr/);
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("US-ENT-07 · F-0239 an account that decided every species of the zone reads the other cause", async () => {
    const text = "Du hast alle passenden Arten schon entschieden.";
    await emptyZone("zone_all_decided", text);
    expect(screen.getByRole("heading", { name: "Keine Vorschläge für Lampe 3" })).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText(CATALOG_NONE)).toBeNull();
  });

  it("US-ENT-07 an account without a zone of that number reads 'Zone n' in the title", async () => {
    await emptyZone("zone_catalog_empty", "Im Katalog passt noch keine Art zu Zone 3.", null);
    expect(screen.getByRole("heading", { name: "Keine Vorschläge für Zone 3" })).toBeTruthy();
  });

  it("US-ENT-07 · F-0240 the empty zone has one filled action 'Art vorschlagen' to the form with the zone, and the plain 'Alle Vorschläge zeigen' (SG-BTN-01, SG-BTN-02)", async () => {
    const { container } = await emptyZone("zone_catalog_empty", CATALOG_NONE);
    const propose = screen.getByRole("link", { name: "Art vorschlagen" });
    expect(propose.getAttribute("href")).toBe("/discover?view=catalog&sheet=propose&zone=3");
    expect(filledIn(container)).toEqual([propose]);
    const all = screen.getByRole("link", { name: "Alle Vorschläge zeigen" });
    expect(all.getAttribute("href")).toBe("/discover?view=suggestions");
    expect(isPlain(all)).toBe(true);
    expect(hasOwnBorder(all)).toBe(false);
    expect(screen.getAllByRole("link", { name: "Art vorschlagen" })).toHaveLength(1);
  });

  it("US-ENT-01 · F-0240 an account without any candidate reads the empty state with 'Art vorschlagen' and no 'Alle Vorschläge zeigen'", async () => {
    stackServer([]);
    render(view);
    expect(await screen.findByText(ALL_DECIDED.text)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Art vorschlagen" }).getAttribute("href")).toBe(
      "/discover?view=catalog&sheet=propose",
    );
    expect(screen.queryByRole("link", { name: "Alle Vorschläge zeigen" })).toBeNull();
  });
});

describe("US-ENT-01 the next card underneath, with ids of its own", () => {
  it("US-ENT-01 shows the content of the next card under the front card, hidden from assistive technology and not focusable", async () => {
    const { container } = await deck();
    const below = container.querySelector<HTMLElement>(".inset-0[aria-hidden='true']");
    expect(below?.querySelector("h2")?.textContent).toBe("Aloe vera");
    expect(below?.hasAttribute("inert")).toBe(true);
    expect(screen.getByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Aloe vera" })).toBeNull();
  });

  it("US-ENT-01 no element id occurs twice while the next card is shown, and each card names itself by its own heading", async () => {
    const { container } = await deck();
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

  it("US-ENT-01 the last card has nothing underneath", async () => {
    const { container } = await deck([suggestion("Ficus lyrata")]);
    expect(container.querySelector(".inset-0[aria-hidden='true']")).toBeNull();
  });

  it("US-QS-15 · US-QS-32 · DS-40 only the front card opens a page: the card underneath is hidden and its Mehr is inert (QG-U5)", async () => {
    const { container } = await deck();
    const below = under(container);
    expect(below?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(below?.closest("[inert]")).not.toBeNull();
    // The card underneath still has the room of the button, so it does not change size when it comes to the front.
    expect(below?.textContent).toContain("Mehr");
    expect(screen.getAllByRole("button", { name: /^Mehr:/ })).toHaveLength(1);
    expect(button("Mehr: Ficus lyrata")).toBeTruthy();
  });

  it("US-QS-32 · US-QS-15 · SG-TYPE-04 at the normal size the card underneath fills its frame like the front card, and does not scroll either", async () => {
    const { container } = await deck();
    expect(under(container)?.className).toContain("flex-none");
    expect(under(container)?.className).not.toMatch(/overflow-(y-)?(auto|scroll)/);
  });
});

describe("US-QS-32 · SG-TYPE-04 at 200 % text the stack scrolls as a whole", () => {
  async function at200() {
    const size = largeRoot();
    const rendered = await deck();
    size.mockRestore();
    return rendered;
  }

  it("US-QS-15 · US-QS-32 issue 2622 the Entdecken stack lays out again when the text size is raised after mount", async () => {
    const { container } = await deck();
    const front = () => screen.getByRole("article");
    expect(decisionRow()?.className).toContain("tall-window:sticky");
    const size = largeRoot();
    act(() => void window.dispatchEvent(new Event("resize")));
    size.mockRestore();
    // The row still sticks and the cards take their own height, as if the stack had mounted at 200 % text.
    expect(decisionRow()?.className).toContain("tall-window:sticky");
    expect(decisionRow()?.className).not.toContain("tall-window:mb-20");
    expect(front().className).toContain("flex-none");
    expect(front().className).not.toContain("flex-1");
    expect(container.querySelector(".min-h-\\[21rem\\]")).toBeNull();
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(front().className).toContain("flex-none");
  });

  it("US-QS-32 · SG-TYPE-04 no element between the card and the stack holds a scroll region of its own", async () => {
    const { container } = await at200();
    const card = screen.getByRole("article");
    expect(card.className).not.toMatch(/overflow-(y-)?(auto|scroll)/);
    for (let el = card.parentElement; el && el !== container; el = el.parentElement)
      expect(el.className).not.toMatch(/overflow-(y-)?(auto|scroll)/);
  });

  it("US-QS-32 · SG-TYPE-04 the card underneath takes its own height too at large text, as the front card does", async () => {
    const { container } = await at200();
    expect(under(container)?.className).toContain("flex-none");
    expect(under(container)?.className).not.toContain("overflow-y-auto");
    expect(under(container)?.className).not.toContain("flex-1");
  });

  it("US-QS-32 · SG-TYPE-04 the decision buttons come after the card in the flow, not under it", async () => {
    await at200();
    const card = screen.getByRole("article");
    for (const name of ["Kein Interesse", "Später", "Wünschen"]) {
      expect(
        card.compareDocumentPosition(button(name)) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(card.contains(button(name))).toBe(false);
    }
  });
});

describe("US-QS-32 · SG-BTN-01 the stack: no outline button (FX-39 sweep 4)", () => {
  it("US-QS-32 · SG-BTN-01 'Kein Interesse' is plain, 'Später' tinted, and 'Wünschen' is the one filled button", async () => {
    const { container } = await deck();
    expect(isPlain(button("Kein Interesse"))).toBe(true);
    expect(hasOwnBorder(button("Kein Interesse"))).toBe(false);
    expect(isTinted(button("Später"))).toBe(true);
    expect(filledIn(container)).toEqual([button("Wünschen")]);
  });

  it("US-QS-32 · SG-BTN-01 'Rückgängig' is a plain button without a border", async () => {
    await deck();
    await userEvent.click(button("Wünschen"));
    const undo = await screen.findByRole("button", { name: "Rückgängig" });
    expect(isPlain(undo)).toBe(true);
    expect(hasOwnBorder(undo)).toBe(false);
  });
});

/** The text the request itself gives when it got no answer (`network.not_reachable`, issue 1884). */
const NO_ANSWER = "Der Server ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.";
const dead = () => Promise.reject(new TypeError("Failed to fetch"));

describe("US-QS-32 a decision without an answer shows the text of its request (issue 1884)", () => {
  it("US-QS-32 a Ja that gets no answer shows the request's own text, not the generic error, and the card is back", async () => {
    await deck(TWO, { decide: dead });
    await userEvent.click(button("Wünschen"));
    expect(await screen.findByText(NO_ANSWER)).toBeTruthy();
    expect(screen.queryByText(GENERIC_ERROR_TEXT)).toBeNull();
    expect(await screen.findByRole("heading", { name: "Ficus lyrata", hidden: true })).toBeTruthy();
  });

  it("US-QS-32 a Rückgängig that gets no answer shows the request's own text too", async () => {
    await deck(TWO, { undo: dead });
    await userEvent.click(button("Wünschen"));
    await userEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
    expect(await screen.findByText(NO_ANSWER)).toBeTruthy();
    expect(screen.queryByText(GENERIC_ERROR_TEXT)).toBeNull();
  });
});

describe("US-ENT-12 the cards are read ahead", () => {
  it("US-ENT-12 reads three cards at the start, with no deck number and nothing in hold", async () => {
    const { server } = await deck(cardsNamed(8));
    expect(server.reads).toHaveLength(1);
    const asked = server.reads[0]?.searchParams ?? new URLSearchParams();
    expect(asked.get("limit")).toBe("3");
    expect(asked.getAll("hold")).toEqual([]);
    expect(asked.has("deck")).toBe(false);
    expect(asked.get("timeZone")).toBeTruthy();
  });
});
