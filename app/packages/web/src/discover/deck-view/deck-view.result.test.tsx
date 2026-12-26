// @vitest-environment jsdom
import type { Suggestion } from "@pflanzendex/core";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UNDO_MS } from "@/shared/feedback/undo-row/use-undo";
import { errorText } from "@/shared/lib/error-text";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { plain } from "@/shared/testing/plain-text";
import { hasOwnBorder, isPlain } from "@/shared/ui/button.roles";
import { renderInRouter as render } from "@/shared/testing/render-in-router/render-in-router";
import {
  API,
  refusal,
  stackServer,
  suggestion,
  token,
  type ServerOverrides,
} from "../stack/stack-server.test-helpers";
import { DeckView } from "./deck-view";

// US-ENT-04, US-ENT-10, US-ENT-12, US-QS-32 (F-0231): after a decision one result line lies over the card for the undo
// window, with its "Rückgängig" where the decision can be taken back.

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ficus = () => suggestion("Ficus lyrata", { germanName: "Geigenfeige" });
const two = () => [ficus(), suggestion("Aloe vera")];
const three = () => [...two(), suggestion("Hoya carnosa")];

async function setup(cards: Suggestion[] = two(), over: ServerOverrides = {}) {
  const server = stackServer(cards, over);
  const rendered = render(
    <section>
      <AnnouncerProvider>
        <DeckView api={API} token={token} />
      </AnnouncerProvider>
    </section>,
  );
  await screen.findByRole("article");
  return { server, rendered };
}

/** The place of the result of a decision, over the card. */
const line = () => document.querySelector<HTMLElement>("[data-decision-line]");
const text = () => plain(line()?.textContent);
const undoButton = () => screen.queryByRole("button", { name: "Rückgängig" });
const region = () => document.querySelector("[aria-live='polite'].sr-only")?.textContent;
const next = (name: string) => screen.findByRole("heading", { name });
/** The line lies over the card: its holder is absolute at the top of the relative wrapper that holds the card. */
const isOverCard = (el: HTMLElement | null) => {
  const holder = el?.parentElement;
  return (
    holder?.classList.contains("absolute") === true &&
    holder.classList.contains("top-2") &&
    holder.parentElement?.classList.contains("relative") === true &&
    holder.parentElement.querySelector("article") !== null
  );
};
const decide = (name: "Wünschen" | "Kein Interesse" | "Später") =>
  userEvent.click(screen.getByRole("button", { name }));

describe("US-ENT-04 · US-QS-32 one result line after a decision (F-0231)", () => {
  it("US-ENT-04 after Wünschen the line says '{Name} auf der Wunschliste · Rückgängig' (the German name, upright)", async () => {
    await setup();
    await decide("Wünschen");
    await next("Aloe vera");
    expect(text()).toBe("Geigenfeige auf der Wunschliste · Rückgängig");
    expect(line()?.querySelector("i")).toBeNull();
    expect(undoButton()).not.toBeNull();
  });

  it("US-ENT-04 after Kein Interesse the line says '{Name} verworfen · Rückgängig'", async () => {
    await setup();
    await decide("Kein Interesse");
    await next("Aloe vera");
    expect(text()).toBe("Geigenfeige verworfen · Rückgängig");
    expect(undoButton()).not.toBeNull();
  });

  it("US-ENT-04 · US-ENT-12 after Später the line says '{Name} übersprungen' and offers no Rückgängig", async () => {
    const { server } = await setup();
    await decide("Später");
    await next("Aloe vera");
    expect(text()).toBe("Geigenfeige übersprungen");
    expect(undoButton()).toBeNull();
    await waitFor(() => expect(server.posts).toHaveLength(1));
    expect(undoButton()).toBeNull();
  });

  it("US-ENT-04 SG-TYPE-06 without a German name the scientific name stands in italics", async () => {
    await setup([suggestion("Ficus lyrata"), suggestion("Aloe vera")]);
    await decide("Wünschen");
    await next("Aloe vera");
    expect(text()).toBe("Ficus lyrata auf der Wunschliste · Rückgängig");
    expect(line()?.querySelector("i")?.textContent).toBe("Ficus lyrata");
  });

  it("US-ENT-04 a German name equal to the scientific name counts as none (F-0067): italics again", async () => {
    await setup([
      suggestion("Ficus lyrata", { germanName: "Ficus lyrata" }),
      suggestion("Aloe vera"),
    ]);
    await decide("Später");
    await next("Aloe vera");
    expect(line()?.querySelector("i")?.textContent).toBe("Ficus lyrata");
  });

  it("US-ENT-04 SG-FEED-05 the line reserves no room: it is empty before the first decision and lies over the top of the card, so nothing moves when it appears", async () => {
    await setup();
    const before = line();
    expect(before).not.toBeNull();
    expect(before?.textContent).toBe("");
    expect(before?.className).not.toContain("min-h");
    expect(isOverCard(before)).toBe(true);
    await decide("Wünschen");
    await next("Aloe vera");
    // The same element holds the result: it was there, empty, and now takes a card surface over the picture.
    expect(line()).toBe(before);
    expect(line()?.className).not.toContain("min-h");
    expect(line()?.className.split(" ")).toEqual(expect.arrayContaining(["bg-card", "border"]));
  });

  it("US-ENT-04 SG-TOUCH-01 the 44 px hit area of 'Rückgängig' stays inside the surface of the line: 12 px of room above and below its text", async () => {
    await setup();
    await decide("Wünschen");
    await next("Aloe vera");
    expect(line()?.className.split(" ")).toContain("py-3");
  });

  it("US-ENT-04 the line comes after the card and before the decision row, so it is over the card and neither covers 'Rückgängig'", async () => {
    await setup();
    await decide("Wünschen");
    await next("Aloe vera");
    const row = screen
      .getByRole("button", { name: "Kein Interesse" })
      .closest("[data-decision-row]");
    const card = screen.getByRole("article");
    expect(
      card.compareDocumentPosition(line() as Node) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(line()?.compareDocumentPosition(row as Node) ?? 0).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(isOverCard(line())).toBe(true);
    // The pinned row is z-10 and never takes the line in.
    expect(row?.className).toContain("z-10");
    expect(row?.contains(line())).toBe(false);
  });

  it("US-ENT-04 SG-TOUCH-01 the Rückgängig of the line is a plain button of 44 px without a border", async () => {
    await setup();
    await decide("Wünschen");
    await next("Aloe vera");
    const undo = undoButton() as HTMLElement;
    expect(undo.tagName).toBe("BUTTON");
    expect(undo.getAttribute("type")).toBe("button");
    expect(undo.className).toContain("min-h-[44px]");
    expect(undo.className).toContain("min-w-[44px]");
    expect(undo.className).toContain("focus-visible:ring-2");
    expect(isPlain(undo)).toBe(true);
    expect(hasOwnBorder(undo)).toBe(false);
  });

  it("US-ENT-04 a tap on Rückgängig of the line takes the decision back through discover.undo and the card returns", async () => {
    const { server } = await setup();
    await decide("Wünschen");
    await userEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
    await next("Geigenfeige");
    expect(server.undos).toEqual(["Ficus lyrata"]);
    expect(undoButton()).toBeNull();
    expect(text()).toBe("");
  });

  it("US-ENT-04 the next decision replaces the line, so only the last one can be taken back", async () => {
    await setup([suggestion("Ficus lyrata"), suggestion("Aloe vera"), suggestion("Hoya carnosa")]);
    await decide("Wünschen");
    await next("Aloe vera");
    await decide("Kein Interesse");
    await next("Hoya carnosa");
    expect(text()).toBe("Aloe vera verworfen · Rückgängig");
    expect(screen.getAllByRole("button", { name: "Rückgängig" })).toHaveLength(1);
  });
});

describe("US-ENT-04 where no card is left the line stands in the flow (F-0231)", () => {
  it("US-ENT-04 the result of the last card stands in the same line, with the one Rückgängig and no outline button", async () => {
    await setup([ficus()]);
    await decide("Kein Interesse");
    await next(
      "Keine neuen Vorschläge: Du besitzt alle Arten des Katalogs oder hast dich schon entschieden.",
    );
    expect(text()).toBe("Geigenfeige verworfen · Rückgängig");
    expect(screen.getAllByRole("button", { name: "Rückgängig" })).toHaveLength(1);
    expect(isPlain(undoButton() as HTMLElement)).toBe(true);
    // The line is part of the view, not a full-width button of its own below the empty state.
    expect(undoButton()?.closest("[data-decision-line]")).toBe(line());
    expect(isOverCard(line())).toBe(false);
    expect(line()?.className).not.toContain("bg-card");
    // No decision button stands beside the line here, so its hit area touches none (SG-TOUCH-01, issue 2769).
    expect(screen.queryByRole("button", { name: /^(Wünschen|Kein Interesse|Später)$/ })).toBeNull();
  });
});

describe("US-ENT-04 the result stays 8 seconds (SG-FEED-03, UNDO_MS)", () => {
  /** The test clock runs on, so the waits of the test library still end; `advance` jumps the 8 s. */
  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it("US-ENT-04 the line and its Rückgängig go after the undo window, and the card shows again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await setup();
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
    const { server } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    await screen.findByRole("button", { name: "Rückgängig" });
    await advance(UNDO_MS + 500);
    fireEvent.keyDown(screen.getByRole("heading", { name: "Aloe vera" }), { key: "Backspace" });
    await advance(100);
    expect(server.undos).toEqual([]);
  });

  it("US-ENT-04 the line of a Später also goes after the window", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Später" }));
    await next("Aloe vera");
    expect(text()).toContain("übersprungen");
    await advance(UNDO_MS + 500);
    expect(text()).toBe("");
  });
});

describe("US-ENT-10 · US-QS-10 the keyboard path and the announcements of the result line", () => {
  it("US-ENT-10 the focus stays on the heading of the next card (SC 2.4.3); the line never takes it", async () => {
    await setup();
    await decide("Wünschen");
    const heading = await next("Aloe vera");
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(line()?.contains(document.activeElement)).toBe(false);
  });

  it("US-ENT-10 the Rückgängig is the next stop after the card and before the decision buttons, in the reading order", async () => {
    await setup();
    await decide("Wünschen");
    await next("Aloe vera");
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

  it("US-ENT-10 Enter on the focused Rückgängig takes the decision back", async () => {
    const { server } = await setup();
    await decide("Wünschen");
    const undo = await screen.findByRole("button", { name: "Rückgängig" });
    undo.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(server.undos).toEqual(["Ficus lyrata"]));
  });

  it("US-ENT-10 · US-QS-10 the live region says the same words as the line: '{Name} auf der Wunschliste', '{Name} verworfen', '{Name} übersprungen'", async () => {
    await setup(three());
    await decide("Wünschen");
    await waitFor(() => expect(region()).toBe("Geigenfeige auf der Wunschliste"));
    await decide("Kein Interesse");
    await waitFor(() => expect(region()).toBe("Aloe vera verworfen"));
    await decide("Später");
    await waitFor(() => expect(region()).toBe("Hoya carnosa übersprungen"));
  });

  it("US-ENT-10 · US-QS-10 Rückgängig is told after the take-back", async () => {
    await setup();
    await decide("Wünschen");
    await userEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
    await waitFor(() => expect(region()).toBe("Rückgängig: die Karte liegt wieder oben."));
  });
});

describe("US-ENT-04 · P-10 a refused Rückgängig keeps the line, so the keeper can try again (F-0231)", () => {
  const NO_ANSWER = "Der Server ist gerade nicht erreichbar. Versuche es gleich noch einmal.";

  async function refusedOnce() {
    let tries = 0;
    const set = await setup(two(), {
      undo: () => (tries++ === 0 ? Promise.reject(new TypeError("Failed to fetch")) : undefined),
    });
    await decide("Wünschen");
    await userEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
    expect(await screen.findByText(NO_ANSWER)).toBeTruthy();
    return set;
  }

  it("US-ENT-04 after a refused Rückgängig the line and its button stay, the error shows, and the card stays where it is", async () => {
    await refusedOnce();
    expect(undoButton()).not.toBeNull();
    expect(text()).toBe("Geigenfeige auf der Wunschliste · Rückgängig");
    // The card stays, under the refusal card.
    expect(screen.getByRole("heading", { name: "Aloe vera", hidden: true })).toBeTruthy();
  });

  it("US-ENT-04 the second try after a refusal takes the decision back: the card returns, the error and the line go", async () => {
    const { server } = await refusedOnce();
    await userEvent.click(screen.getByRole("button", { name: "Rückgängig" }));
    await next("Geigenfeige");
    expect(server.undos).toEqual(["Ficus lyrata", "Ficus lyrata"]);
    expect(screen.queryByText(NO_ANSWER)).toBeNull();
    expect(undoButton()).toBeNull();
    expect(text()).toBe("");
  });

  it("US-ENT-10 Backspace tries again after a refusal, as the button does", async () => {
    const { server } = await refusedOnce();
    // The focus is on the refusal card, and the key of the deck still works from there.
    fireEvent.keyDown(screen.getByRole("alert"), { key: "Backspace" });
    await next("Geigenfeige");
    expect(server.undos).toHaveLength(2);
  });

  it("US-ENT-04 a refusal does not stop the undo window: the line still goes after 8 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await refusedOnce();
    await act(() => vi.advanceTimersByTimeAsync(UNDO_MS + 500));
    expect(undoButton()).toBeNull();
    expect(text()).toBe("");
  });
});

describe("US-QS-32 · US-ENT-04 a Rückgängig refused for good ends the line with the refusal (issue 3248)", () => {
  it.each(["discover.undo_not_last", "discover.undo_changed", "discover.not_a_decision"] as const)(
    "US-QS-32 · US-ENT-04 after %s the refusal shows, the line and its button are gone and Backspace does nothing",
    async (code) => {
      const { server } = await setup(two(), { undo: () => refusal(409, code) });
      await decide("Wünschen");
      await userEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
      expect((await screen.findByRole("alert")).textContent).toBe(errorText(code));
      expect(undoButton()).toBeNull();
      expect(text()).toBe("");
      // The button left with the line: the focus is on the reason, not on the page (SG-BASE-01).
      expect(document.activeElement).toBe(screen.getByRole("alert"));
      fireEvent.keyDown(screen.getByRole("alert"), { key: "Backspace" });
      await act(() => Promise.resolve());
      expect(server.undos).toHaveLength(1);
    },
  );
});

describe("US-QS-32 · SG-FEED-05 the line reserves no room at any text size", () => {
  it("US-QS-32 at 200 % text the line has no minimum height either and still lies over the card", async () => {
    vi.spyOn(window, "getComputedStyle").mockReturnValue({
      fontSize: "32px",
    } as CSSStyleDeclaration);
    await setup();
    expect(line()?.className).not.toContain("min-h");
    expect(isOverCard(line())).toBe(true);
  });
});
