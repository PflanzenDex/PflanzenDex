// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DecisionRow } from "../decision-row/decision-row";
import { RefusalCard, RefusalRow, useRefusal, type Refusal } from "./refusal-card";

// jsdom measures nothing: a card is 300 px wide, so a swipe has a threshold.
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 300,
  });
});
afterEach(() => {
  cleanup();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

const TEXT = "Diese Anfrage lässt sich nicht mehr zurücknehmen.";

/** A stack of one card as the decks build it: the refusal lies on it, the row shows its button while it does. */
function Deck(props: { decide?: () => void }) {
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const state = useRefusal(refusal, () => setRefusal(null));
  const refuse = () => setRefusal((r) => ({ id: (r?.id ?? 0) + 1, text: TEXT }));
  return (
    <>
      <RefusalCard state={state}>
        <article aria-label="Karte">
          <h2 tabIndex={-1}>Echte Aloe</h2>
          <a href="#details">Details</a>
        </article>
      </RefusalCard>
      {state.refusal !== null ? (
        <RefusalRow state={state} />
      ) : (
        <DecisionRow yes={{ label: "Anfragen", onClick: props.decide ?? (() => undefined) }} />
      )}
      <button type="button" onClick={refuse}>
        Ablehnen lassen
      </button>
    </>
  );
}

const refuse = () => fireEvent.click(screen.getByRole("button", { name: "Ablehnen lassen" }));
const heading = () => screen.getByRole("heading", { name: "Echte Aloe", hidden: true });
const gone = () => waitFor(() => expect(screen.queryByRole("alert")).toBeNull());

describe("US-TAU-06 · US-ENT-12 · P-10 a refused write lies on the card stack as its own card (SG-FEED-05)", () => {
  it("US-TAU-06 US-ENT-12 without a refusal the card is as it was: nothing is hidden or inert", () => {
    render(<Deck />);
    expect(screen.getByRole("article", { name: "Karte" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("link", { name: "Details" }).closest("[inert]")).toBeNull();
  });

  it("US-TAU-06 US-ENT-12 the card says why and the card under it is hidden and inert, so nothing is decided about it", () => {
    render(<Deck />);
    refuse();
    expect(screen.getByRole("alert").textContent).toBe(TEXT);
    expect(screen.queryByRole("article", { name: "Karte" })).toBeNull();
    const link = screen.getByRole("link", { name: "Details", hidden: true });
    expect(link.closest("[inert]")).not.toBeNull();
    // The one button of the row passes the card; "Anfragen" is not there to decide the hidden card.
    expect(screen.queryByRole("button", { name: "Anfragen" })).toBeNull();
    expect(screen.getByRole("button", { name: "Weiter" })).toBeTruthy();
  });

  it("US-TAU-06 US-ENT-12 takes the focus when no control holds it, not from one that does (issue 3228)", () => {
    render(<Deck />);
    refuse();
    expect(document.activeElement).toBe(screen.getByRole("alert"));
    cleanup();
    render(<Deck />);
    const other = screen.getByRole("button", { name: "Ablehnen lassen" });
    other.focus();
    refuse();
    expect(document.activeElement).toBe(other);
  });

  it("US-TAU-06 US-ENT-12 takes the focus from the title of the card it covers, which is no control", () => {
    render(<Deck />);
    heading().focus();
    refuse();
    expect(document.activeElement).toBe(screen.getByRole("alert"));
  });

  it("US-TAU-06 US-ENT-12 a second refusal with the same text is a new alert (issue 3228)", () => {
    render(<Deck />);
    refuse();
    const first = screen.getByRole("alert");
    refuse();
    expect(screen.getByRole("alert")).not.toBe(first);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("US-TAU-06 US-ENT-12 'Weiter' passes it: the card stands complete under it, the focus goes to its title and nothing is decided", async () => {
    const user = userEvent.setup();
    const decide = vi.fn();
    render(<Deck decide={decide} />);
    refuse();
    await user.click(screen.getByRole("button", { name: "Weiter" }));
    await gone();
    expect(screen.getByRole("article", { name: "Karte" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Details" }).closest("[inert]")).toBeNull();
    expect(document.activeElement).toBe(heading());
    expect(decide).not.toHaveBeenCalled();
  });

  it("US-TAU-06 US-ENT-12 Enter on 'Weiter' passes it", async () => {
    const user = userEvent.setup();
    render(<Deck />);
    refuse();
    screen.getByRole("button", { name: "Weiter" }).focus();
    await user.keyboard("{Enter}");
    await gone();
  });

  it.each(["Escape", "ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"])(
    "US-TAU-06 US-ENT-12 %s on the card passes it",
    async (key) => {
      render(<Deck />);
      refuse();
      fireEvent.keyDown(screen.getByRole("alert"), { key });
      await gone();
    },
  );

  it("US-TAU-06 US-ENT-12 a key with a modifier and another key stay with the browser", () => {
    render(<Deck />);
    refuse();
    const alert = screen.getByRole("alert");
    expect(fireEvent.keyDown(alert, { key: "ArrowLeft", altKey: true })).toBe(true);
    expect(fireEvent.keyDown(alert, { key: "Backspace" })).toBe(true);
    expect(screen.getByRole("alert")).toBe(alert);
  });

  it("US-TAU-06 US-ENT-12 a swipe passes it, a tap does not", async () => {
    render(<Deck />);
    refuse();
    const card = screen.getByRole("alert");
    fireEvent.pointerDown(card, { clientX: 300, clientY: 300 });
    fireEvent.pointerUp(card, { clientX: 301, clientY: 300 });
    expect(screen.getByRole("alert")).toBe(card);
    fireEvent.pointerDown(card, { clientX: 300, clientY: 300 });
    fireEvent.pointerMove(card, { clientX: 100, clientY: 300 });
    fireEvent.pointerUp(card, { clientX: 100, clientY: 300 });
    await gone();
    expect(screen.getByRole("article", { name: "Karte" })).toBeTruthy();
  });
});
