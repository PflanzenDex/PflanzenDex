// @vitest-environment jsdom
import type { MatchCard as Card, MatchEntry } from "@pflanzendex/core";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { filledIn, hasOwnBorder } from "@/shared/ui/button.roles";
import { initialDeck } from "../deck-state";
import { End } from "./deck-end";

// US-TAU-02, US-TAU-06, US-TAU-07 (F-0283): the end card of the match deck: "Für jetzt durch", one meta line with the counts above
// zero, one filled action chosen by the counts, and the line that new offers come by themselves.

afterEach(cleanup);

const card = { offerId: "o1", ownerName: "Ben", speciesLatin: "Aloe vera" } as unknown as Card;
const entry = (n: number, answer: "no" | "later"): MatchEntry =>
  ({
    offerId: `o${n}`,
    answer,
    answeredOn: "2026-10-12",
    speciesLatin: "Aloe vera",
    speciesGerman: "Echte Aloe",
    giverName: "Ben",
    state: "open",
    card: answer === "later" ? card : null,
  }) as MatchEntry;
const entries = (later: number, declined: number) => [
  ...Array.from({ length: later }, (_, i) => entry(i, "later")),
  ...Array.from({ length: declined }, (_, i) => entry(100 + i, "no")),
];

function show(props: {
  requested?: number;
  later?: number;
  declined?: number;
  calm?: boolean;
  error?: string;
}) {
  const dispatch = vi.fn();
  const start = initialDeck(
    [],
    entries(props.later ?? 0, props.declined ?? 0),
    props.requested ?? 0,
  );
  const s = { ...start, error: props.error ?? null };
  const view = render(
    <MemoryRouter>
      <End calm={props.calm ?? false} s={s} dispatch={dispatch} heading={null} />
    </MemoryRouter>,
  );
  return { dispatch, ...view };
}

/** The meta line under the title: the paragraph whose parts are the counts. */
const metaLine = (container: HTMLElement) =>
  container.querySelector("[data-end-counts]") as HTMLElement | null;

describe("US-TAU-02 · F-0283 the end card: title, one meta line, one action, one line of description", () => {
  it("US-TAU-02 the title is 'Für jetzt durch' and the description says that new offers come by themselves", () => {
    show({ requested: 1 });
    expect(screen.getByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    expect(screen.getByText("Neue Angebote erscheinen hier von selbst.")).toBeTruthy();
  });

  it("US-QS-32 issue 2769 item 6 the card is the shared compact EmptyState: one card holds title, counts line, description and the action, in this order", () => {
    const { container } = show({ requested: 1, declined: 2 });
    // The hand-built <section> is gone; the shared state is a plain card with the one heading of the end.
    expect(container.querySelector("section")).toBeNull();
    const cards = container.querySelectorAll(".rounded-card");
    expect(cards).toHaveLength(1);
    const card = cards[0] as HTMLElement;
    const title = screen.getByRole("heading", { name: "Für jetzt durch" });
    const counts = metaLine(container) as HTMLElement;
    const description = screen.getByText("Neue Angebote erscheinen hier von selbst.");
    const action = screen.getByRole("link", { name: "Anfragen ansehen" });
    for (const part of [title, counts, description, action]) expect(card.contains(part)).toBe(true);
    const follows = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(
      follows(title, counts) && follows(counts, description) && follows(description, action),
    ).toBe(true);
    // The compact state has no icon tile (issue 1343): the card holds no decorative mark.
    expect(card.querySelector('[aria-hidden="true"]')).toBeNull();
  });

  it("US-TAU-02 the meta line shows only the counts above zero, joined by a dot: '1 angefragt · 2 abgelehnt'", () => {
    const { container } = show({ requested: 1, declined: 2 });
    expect(plain(metaLine(container)?.textContent)).toBe("1 angefragt · 2 abgelehnt");
  });

  it("US-TAU-02 all three counts above zero read '1 angefragt · 1 für später · 2 abgelehnt', in this order", () => {
    const { container } = show({ requested: 1, later: 1, declined: 2 });
    expect(plain(metaLine(container)?.textContent)).toBe(
      "1 angefragt · 1 für später · 2 abgelehnt",
    );
  });

  it("US-TAU-02 SG-TYPE-05 the meta line breaks only between its counts (metaParts)", () => {
    const { container } = show({ requested: 1, later: 3, declined: 2 });
    const parts = Array.from(
      metaLine(container)?.querySelectorAll<HTMLElement>("[data-meta-part]") ?? [],
    );
    expect(parts.map((p) => plain(p.textContent))).toEqual([
      "1 angefragt ·",
      "3 für später ·",
      "2 abgelehnt",
    ]);
  });

  it("US-TAU-02 a count of zero is not shown: no '0 angefragt', and no meta line when every count is zero", () => {
    const { container } = show({ declined: 1 });
    expect(plain(metaLine(container)?.textContent)).toBe("1 abgelehnt");
    cleanup();
    const none = show({});
    expect(metaLine(none.container)).toBeNull();
    expect(document.body.textContent).not.toMatch(/0 angefragt|0 für später|0 abgelehnt/);
  });

  it("US-TAU-07 US-ACH-08 calm mode shows no counts, whatever they are, and keeps title, description and action", () => {
    const { container } = show({ requested: 2, later: 1, declined: 3, calm: true });
    expect(metaLine(container)).toBeNull();
    // The link "Später und abgelehnt" stays: a name, not a count.
    expect(document.body.textContent).not.toMatch(/\d\s*(angefragt|für später|abgelehnt)/);
    expect(screen.getByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    expect(screen.getByText("Neue Angebote erscheinen hier von selbst.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Anfragen ansehen" })).toBeTruthy();
  });
});

describe("US-TAU-02 · F-0283 the one filled action follows the counts", () => {
  it("US-TAU-02 with a request the action is the link 'Anfragen ansehen' to the requests of the exchange", () => {
    const { container } = show({ requested: 1, later: 2, declined: 2 });
    const action = screen.getByRole("link", { name: "Anfragen ansehen" });
    expect(action.getAttribute("href")).toBe("/friends/exchange?part=requests");
    expect(filledIn(container)).toEqual([action]);
    expect(screen.queryByRole("button", { name: "Diese Karten jetzt ansehen" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Abgelehnte ansehen" })).toBeNull();
  });

  it("US-TAU-02 US-QS-32 issue 2769 item 7 without a request but with cards for later the action is 'Diese Karten jetzt ansehen', the name of the list's button, and shows those cards again", async () => {
    const { container, dispatch } = show({ later: 2, declined: 1 });
    const action = screen.getByRole("button", { name: "Diese Karten jetzt ansehen" });
    expect(filledIn(container)).toEqual([action]);
    // The name "Später ansehen" is the heading of the list; no button carries it (SG-COPY-03).
    expect(screen.queryByRole("button", { name: "Später ansehen" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Anfragen ansehen" })).toBeNull();
    await userEvent.click(action);
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: "again" });
  });

  it("US-TAU-06 P-09 with only declined offers the action is the link 'Abgelehnte ansehen' to their page, and no second link names it", () => {
    const { container } = show({ declined: 2 });
    const action = screen.getByRole("link", { name: "Abgelehnte ansehen" });
    expect(action.getAttribute("href")).toBe("/friends/match/answers");
    expect(filledIn(container)).toEqual([action]);
    expect(screen.getAllByRole("link")).toEqual([action]);
    expect(screen.queryByRole("button")).toBeNull();
    expect(plain(metaLine(container)?.textContent)).toBe("2 abgelehnt");
    expect(screen.getByText("Neue Angebote erscheinen hier von selbst.")).toBeTruthy();
  });

  it.each([
    ["a request", { requested: 1, declined: 1 }],
    ["cards for later", { later: 2 }],
  ])(
    "US-TAU-06 issue 3316 with %s the lists are one link 'Später und abgelehnt' under the card, never on this page",
    (_case, counts) => {
      show(counts);
      const link = screen.getByRole("link", { name: "Später und abgelehnt" });
      expect(link.getAttribute("href")).toBe("/friends/match/answers");
      expect(screen.queryByRole("region", { name: /^(Abgelehnt|Später)/ })).toBeNull();
    },
  );

  it("US-TAU-06 with nothing in the lists the end card has no link to them", () => {
    show({ requested: 1 });
    expect(screen.queryByRole("link", { name: "Später und abgelehnt" })).toBeNull();
  });

  it("US-TAU-02 P-09 with nothing at all the card still says what to do next: the link to the requests", () => {
    show({});
    expect(screen.getByRole("link", { name: "Anfragen ansehen" })).toBeTruthy();
  });

  it("US-QS-32 SG-BTN-01 the filled action has no border of its own, and there is exactly one filled button", () => {
    const { container } = show({ requested: 1, declined: 1 });
    const [filled] = filledIn(container);
    expect(filledIn(container)).toHaveLength(1);
    expect(hasOwnBorder(filled as HTMLElement)).toBe(false);
  });
});

describe("US-TAU-02 · P-10 a refused write at the end of the deck shows its reason (issue 3020)", () => {
  const scrolled = vi.fn();
  afterEach(() => {
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    scrolled.mockReset();
  });

  it("US-TAU-02 P-10 the error is one alert under the end card and comes into view", () => {
    Element.prototype.scrollIntoView = scrolled;
    show({ declined: 1, error: "Das hat nicht geklappt." });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Das hat nicht geklappt.");
    const title = screen.getByRole("heading", { name: "Für jetzt durch" });
    expect(title.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scrolled).toHaveBeenCalledExactlyOnceWith({ block: "nearest" });
    expect(scrolled.mock.contexts[0]).toBe(alert);
  });

  it("US-TAU-02 without an error the end view has no alert", () => {
    show({ declined: 1 });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
