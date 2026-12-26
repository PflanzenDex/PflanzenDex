// @vitest-environment jsdom
import { ERROR_TEXTS, type Suggestion } from "@pflanzendex/core";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLocation } from "react-router";
import { renderInRouter as render } from "@/shared/testing/render-in-router/render-in-router";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import {
  API,
  drag,
  measuredCards,
  refusal,
  stackServer,
  suggestion as plainSuggestion,
  token,
  type ServerOverrides,
} from "../stack/stack-server.test-helpers";
import { DiscoverPage } from "./discover-page";

const suggestion = (species: string, extra: Partial<Suggestion> = {}) =>
  plainSuggestion(species, {
    germanName: null,
    summary: "Eine robuste Zimmerpflanze.",
    family: "Asparagaceae",
    lightZone: 3,
    difficulty: 2,
    imageUrl: "https://upload.example/aspidistra.jpg",
    sourceUrl: "https://de.wikipedia.org/wiki/Aspidistra",
    reasons: [
      "Diese Art hast du noch nicht gefangen.",
      "Neue Familie: Asparagaceae fehlt dir noch im Pokédex.",
    ],
    ...extra,
  });
const two = () => [suggestion("Aspidistra elatior"), suggestion("Ficus lyrata")];
const three = () => [...two(), suggestion("Aloe vera")];
const page = <DiscoverPage api={API} token={token} />;

/** The page over a server with `cards`, at its first card. */
async function open(cards: Suggestion[] = two(), over: ServerOverrides = {}) {
  const server = stackServer(cards, over);
  const rendered = render(page);
  await screen.findByRole("article");
  return { server, rendered };
}

const card = () => screen.getByRole("article");
const next = (name: string) => screen.findByRole("heading", { name });
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => userEvent.click(button(name));
const back = () => screen.findByRole("button", { name: "Rückgängig" });
const nothingLeft = () => screen.findByRole("heading", { name: /Keine neuen Vorschläge/ });

/** The address of the router, so a test sees where "Mehr" leads (US-QS-32). */
function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

let unmeasure: () => void;
beforeEach(() => {
  unmeasure = measuredCards();
});
afterEach(() => {
  cleanup();
  unmeasure();
  setViewportWidth(1024);
  vi.unstubAllGlobals();
});

describe("US-ENT-01 suggestions as a card", () => {
  it("US-ENT-01 · US-QS-32 shows one card with the name, the picture with its credit and the two facts; the rest is on the page of Mehr", async () => {
    stackServer([
      suggestion("Aspidistra elatior", { germanName: "Schusterpalme" }),
      suggestion("Ficus lyrata"),
    ]);
    setViewportWidth(360);
    render(
      <>
        {page}
        <Where />
      </>,
      { url: "/discover?view=suggestions" },
    );
    const c = within(await screen.findByRole("article"));
    expect(c.getByRole("heading", { name: "Schusterpalme" })).toBeTruthy();
    expect(c.getByText("Aspidistra elatior").tagName).toBe("I");
    expect(c.getByText("Lichtzone 3")).toBeTruthy();
    expect(c.getByText("Mittel")).toBeTruthy();
    expect(c.getByRole("link", { name: "Bild: Wikipedia (CC BY-SA)" }).getAttribute("href")).toBe(
      "https://de.wikipedia.org/wiki/Aspidistra",
    );
    expect(c.getAllByRole("listitem")).toHaveLength(2);
    expect(c.getByRole("img").getAttribute("alt")).toBe("Bild von Aspidistra elatior");
    expect(c.queryByText("Eine robuste Zimmerpflanze.")).toBeNull();
    expect(document.body.textContent).not.toMatch(/%|Match|Karte \d/);
    // The text, the attributes and the reasons are on the page that Mehr pushes (US-QS-32), no sheet.
    await userEvent.click(c.getByRole("button", { name: "Mehr: Aspidistra elatior" }));
    expect(screen.getByTestId("where").textContent).toBe("/discover/card/Aspidistra%20elatior");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-ENT-01 reads every unknown value as unbekannt, never a number", async () => {
    await open([
      suggestion("Aloe vera", {
        germanName: null,
        summary: null,
        lightZone: null,
        difficulty: null,
        imageUrl: null,
        sourceUrl: null,
      }),
    ]);
    const c = within(card());
    expect(c.getByText("Deutscher Name unbekannt")).toBeTruthy();
    expect(c.getByText("Lichtzone unbekannt")).toBeTruthy();
    expect(c.getByText("Schwierigkeit unbekannt")).toBeTruthy();
    expect(c.queryByRole("link")).toBeNull();
  });

  it("US-ENT-01 offers Wünschen, and below it Kein Interesse and Später, as buttons and moves to the next card", async () => {
    await open();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Mehr",
      "Wünschen",
      "Kein Interesse",
      "Später",
    ]);
    await click("Später");
    expect(await next("Ficus lyrata")).toBeTruthy();
  });

  it("US-ENT-01 a swipe to the left or right decides like the buttons, a short one does not", async () => {
    await open(three());
    drag(card(), -140, 5);
    expect(await next("Ficus lyrata")).toBeTruthy();
    drag(card(), 140, 5);
    expect(await next("Aloe vera")).toBeTruthy();
    drag(card(), 20, 5);
    expect(await next("Aloe vera")).toBeTruthy();
  });

  it("US-ENT-01 · F-0240 without candidates says why and offers to propose a species, at the form (not the list)", async () => {
    stackServer([]);
    render(page);
    expect(await nothingLeft()).toBeTruthy();
    expect(screen.getByText("Schlage eine neue Art für den Katalog vor.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Art vorschlagen" }).getAttribute("href")).toBe(
      "/discover?view=catalog&sheet=propose",
    );
  });

  it("US-ENT-01 a failing server shows the error with a retry, not an empty stack (P-10)", async () => {
    stackServer(two(), { read: () => refusal(500, "system.unexpected") });
    render(page);
    expect(await screen.findByText(ERROR_TEXTS["system.unexpected"])).toBeTruthy();
    expect(screen.getByRole("button", { name: /Erneut versuchen/ })).toBeTruthy();
  });

  it("US-ENT-01 the next card is shown underneath, and no id occurs twice on the page", async () => {
    const { rendered } = await open();
    const { container } = rendered;
    expect(container.querySelector(".inset-0[aria-hidden='true']")?.textContent).toContain(
      "Ficus lyrata",
    );
    const ids = Array.from(container.querySelectorAll("[id]"), (e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("US-QS-14 focus follows the view (SC 2.4.3)", () => {
  it("US-QS-14 after the last decision the focus is on the heading of the empty state, in the commit that shows it", async () => {
    await open([suggestion("Aspidistra elatior")]);
    // The focus at the moment the heading enters the DOM, read before any wait of the test can let React's effects run.
    let focusWhenShown: Element | null | undefined;
    const observer = new MutationObserver(() => {
      if (focusWhenShown !== undefined) return;
      const shown = Array.from(document.querySelectorAll("h2")).find((h) =>
        /Keine neuen Vorschläge/.test(h.textContent ?? ""),
      );
      if (shown) focusWhenShown = document.activeElement;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    try {
      await click("Wünschen");
      const end = await nothingLeft();
      expect(focusWhenShown).toBe(end);
    } finally {
      observer.disconnect();
    }
  });
});

describe("US-ENT-04 decisions are saved", () => {
  it("US-QS-32 the stack names its decisions in object-free words: Wünschen, Kein Interesse, Später; no button reads Ja or Nein", async () => {
    await open();
    for (const name of ["Wünschen", "Kein Interesse", "Später"]) expect(button(name)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^(Ja|Nein)$/ })).toBeNull();
    expect(
      screen.getByText(
        "„Wünschen“ legt die Art auf die Wunschliste, „Kein Interesse“ verwirft sie dort, „Später“ stellt die Art zurück.",
      ),
    ).toBeTruthy();
  });

  it("US-ENT-04 · US-ENT-12 each decision is written at once, with the stack moving on: Wünschen, Kein Interesse, Später", async () => {
    const { server } = await open(three());
    await click("Wünschen");
    await next("Ficus lyrata");
    await click("Kein Interesse");
    await next("Aloe vera");
    await click("Später");
    expect(await nothingLeft()).toBeTruthy();
    await waitFor(() =>
      expect(server.posts.map((p) => [p.species, p.decision])).toEqual([
        ["Aspidistra elatior", "yes"],
        ["Ficus lyrata", "no"],
        ["Aloe vera", "later"],
      ]),
    );
  });

  it("US-ENT-04 a swipe to the right decides Wünschen, a swipe to the left Kein Interesse", async () => {
    const { server } = await open();
    drag(card(), 140, 5);
    await next("Ficus lyrata");
    drag(card(), -140, 5);
    await nothingLeft();
    await waitFor(() => expect(server.posts.map((p) => p.decision)).toEqual(["yes", "no"]));
  });

  it("US-ENT-04 · P-10 a species that is not suggested any more leaves the stack, and the page says why", async () => {
    await open(two(), { decide: () => refusal(409, "discover.not_suggested") });
    await click("Wünschen");
    expect((await screen.findByRole("alert")).textContent).toBe(
      ERROR_TEXTS["discover.not_suggested"],
    );
    expect(screen.getByRole("heading", { name: "Ficus lyrata", hidden: true })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Rückgängig" })).toBeNull();
  });
});

describe("US-ENT-07 Discover for a zone", () => {
  it("US-ENT-07 asks the server for the zone and shows which zone the stack is for", async () => {
    const server = stackServer(two(), {
      zoneFilter: { zone: 3, name: "Lampe 3", available: 5, shortfall: null },
    });
    render(<DiscoverPage api={API} token={token} zone={3} />);
    await screen.findByRole("article");
    expect(screen.getByText("Vorschläge für Lampe 3")).toBeTruthy();
    expect(server.reads[0]?.searchParams.get("zone")).toBe("3");
  });

  it("US-ENT-07 without a zone the request carries no zone", async () => {
    const { server } = await open();
    expect(server.reads[0]?.searchParams.has("zone")).toBe(false);
  });
});

describe("US-ENT-01 the card flies off for a decision, the keyboard decides without a pointer", () => {
  it("US-ENT-01 · US-ENT-12 a swipe up or down on the grip is Später: the card leaves and the species is moved back", async () => {
    const { server } = await open();
    drag(document.querySelector("[data-grip]") ?? card(), 0, -180);
    expect(await next("Ficus lyrata")).toBeTruthy();
    await waitFor(() => expect(server.posts.map((p) => p.decision)).toEqual(["later"]));
  });

  it("US-ENT-01 the keyboard decides without a pointer: Enter on Wünschen writes Yes and the card leaves", async () => {
    const { server } = await open();
    button("Wünschen").focus();
    await userEvent.keyboard("{Enter}");
    expect(await next("Ficus lyrata")).toBeTruthy();
    await waitFor(() => expect(server.posts.map((p) => p.decision)).toEqual(["yes"]));
  });
});

describe("US-ENT-04 Rückgängig takes the last decision back", () => {
  it("US-ENT-04 Rückgängig takes the Wünschen back on the server and the card returns to the front", async () => {
    const { server } = await open();
    expect(screen.queryByRole("button", { name: "Rückgängig" })).toBeNull();
    await click("Wünschen");
    await next("Ficus lyrata");
    await userEvent.click(await back());
    expect(await next("Aspidistra elatior")).toBeTruthy();
    expect(server.undos).toEqual(["Aspidistra elatior"]);
    expect(screen.queryByRole("button", { name: "Rückgängig" })).toBeNull();
  });

  it("US-ENT-04 with no card left Rückgängig brings the last card back", async () => {
    await open([suggestion("Aspidistra elatior")]);
    await click("Wünschen");
    await nothingLeft();
    await userEvent.click(await back());
    expect(await next("Aspidistra elatior")).toBeTruthy();
    expect(screen.queryByText(/Keine neuen Vorschläge/)).toBeNull();
  });

  it("US-ENT-04 only the last decision can be taken back: after a Später the button is gone", async () => {
    await open(three());
    await click("Wünschen");
    await next("Ficus lyrata");
    await click("Später");
    await next("Aloe vera");
    expect(screen.queryByRole("button", { name: "Rückgängig" })).toBeNull();
  });

  it("US-ENT-04 a refused undo keeps the card and the line, and shows the reason with the next step (P-10)", async () => {
    // A failure a second try can pass; a final refusal ends the line (issue 3248, deck-view.result.test.tsx).
    const { server } = await open(two(), { undo: () => refusal(500, "system.unexpected") });
    await click("Wünschen");
    await next("Ficus lyrata");
    await userEvent.click(await back());
    expect((await screen.findByRole("alert")).textContent).toBe(ERROR_TEXTS["system.unexpected"]);
    expect(screen.getByRole("heading", { name: "Ficus lyrata", hidden: true })).toBeTruthy();
    // Only a success ends the result line: after a refusal the keeper can try again within the 8 s.
    expect(screen.queryByRole("button", { name: "Rückgängig" })).not.toBeNull();
    expect(server.undos).toHaveLength(1);
  });

  it("US-ENT-04 Rückgängig is reachable by keyboard, and the focus goes to the card it brings back (NFR-13, SC 2.4.3)", async () => {
    await open();
    await click("Wünschen");
    await next("Ficus lyrata");
    const undo = await back();
    undo.focus();
    await userEvent.keyboard("{Enter}");
    const title = await next("Aspidistra elatior");
    await waitFor(() => expect(document.activeElement).toBe(title));
  });
});
