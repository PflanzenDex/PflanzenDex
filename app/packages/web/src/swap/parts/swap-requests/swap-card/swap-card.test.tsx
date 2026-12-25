// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { SwapCard } from "./swap-card";

afterEach(cleanup);

const side = (extra: Record<string, unknown> = {}) =>
  ({
    swapId: "s1",
    role: "giver",
    otherName: "Ben",
    offerId: "o1",
    speciesLatin: "Aloe vera",
    speciesGerman: "Echte Aloe",
    type: "cutting",
    mode: "swap",
    counterName: "Mein Haworthia",
    counterText: null,
    status: "requested",
    requestedAt: "2026-10-09T10:00:00.000Z",
    reason: null,
    cause: null,
    proposal: false,
    decidedAt: null,
    confirmedGiver: false,
    confirmedRecipient: false,
    specimenName: null,
    givenSpecimenId: null,
    receivedSpecimenId: null,
    handedOverAt: null,
    ...extra,
  }) as never;

const show = (extra: Record<string, unknown> = {}) =>
  render(<SwapCard s={side(extra)} busy={false} onAnswer={vi.fn()} onHandover={vi.fn()} />);

describe("US-QS-32 #2050 · SG-LIST-01 the body of a request's page is dense enough for a phone", () => {
  it("US-QS-32 #2050 · SG-TYPE-08 the page's heading names the species, so the body does not repeat it and adds only its scientific name once", () => {
    show();
    expect(screen.getByText("Angefragt")).toBeTruthy();
    expect(screen.queryByText(/Echte Aloe/)).toBeNull();
    // The scientific name stands below the German heading of the page (issue 2175).
    expect(screen.getAllByText("Aloe vera")).toHaveLength(1);
  });

  it("US-QS-32 · SG-LIST-01 the answer buttons are 44 px touch targets (SG-TOUCH-01), not 48 px, and the first two stay next to each other", () => {
    show();
    for (const name of [/^Annehmen/, /^Ablehnen/, /^Anderes vorschlagen/]) {
      const button = screen.getByRole("button", { name });
      expect(button.className).toContain("min-h-[44px]");
      expect(button.className).not.toContain("min-h-[48px]");
    }
    expect(screen.getByRole("button", { name: /^Annehmen/ }).className).toContain("flex-1");
    expect(screen.getByRole("button", { name: /^Ablehnen/ }).className).toContain("flex-1");
  });

  it("US-QS-32 #2004 · SG-LIST-01 the card can shrink and its words wrap, so at 200 % text a long name or friend never widens the page", () => {
    const { container } = show({ otherName: "Dr Seed Zwei mit einem sehr langen Namen" });
    const card = container.firstElementChild as HTMLElement;
    expect(card.className).toContain("min-w-0");
    expect(card.className).toContain("break-words");
  });

  it("US-QS-32 · SG-LIST-01 the recipient's withdraw button is a 44 px target of its own below the facts", () => {
    show({ role: "recipient" });
    const withdraw = screen.getByRole("button", { name: /Anfrage zurückziehen/ });
    expect(withdraw.className).toContain("min-h-[44px]");
    expect(withdraw.className).toContain("w-full");
  });

  it("US-QS-32 #2051 · SG-BTN-02 the card of a waiting request has exactly one filled button", () => {
    show();
    const filled = screen
      .getAllByRole("button")
      .filter((b) => b.className.split(/\s+/).includes("bg-primary"));
    expect(filled.map((b) => b.textContent)).toEqual(["Annehmen"]);
  });
});

describe("US-SOZ-04 SN-1 SN-2 a swap card names the counter-offer it is given", () => {
  it("US-SOZ-04 SN-1 the giver's own card of a private proposal reads the counter-offer as 'unbekannte Art'", () => {
    show({
      speciesLatin: "Privatus annae",
      speciesGerman: "Annas Geheimart",
      counterName: "unbekannte Art",
    });
    expect(screen.getByText("Gegenangebot: unbekannte Art")).toBeTruthy();
  });

  it("US-SOZ-04 SN-1 the recipient's card keeps the name of its own counter species", () => {
    show({
      role: "recipient",
      speciesLatin: null,
      speciesGerman: null,
      counterName: "Bens Geheimart",
    });
    expect(screen.getByText("Gegenangebot: Bens Geheimart")).toBeTruthy();
  });
});

describe("US-SOZ-10 a swap card tells when the counter-offer changed and offers the change only with its action", () => {
  it("US-SOZ-10 the giver's card of a changed counter-offer says the day in the app's date format", () => {
    show({ counterChangedOn: "2026-10-17" });
    expect(screen.getByText("Gegenangebot geändert am 17.10.2026")).toBeTruthy();
  });

  it("US-SOZ-10 the giver's card of a counter-offer that never changed says nothing about a change", () => {
    show({ counterChangedOn: null });
    expect(screen.queryByText(/Gegenangebot geändert/)).toBeNull();
  });

  it("US-SOZ-10 the giver's card of a proposal to the requester has no change line beside the proposal", () => {
    show({
      counterChangedOn: "2026-10-17",
      proposal: true,
      counterName: null,
      counterText: "Ein Ableger",
    });
    expect(screen.queryByText(/Gegenangebot geändert/)).toBeNull();
  });

  it("US-SOZ-10 the requester's card has no 'Gegenangebot ändern' without the action the page gives it", () => {
    show({ role: "recipient" });
    expect(screen.queryByRole("button", { name: /Gegenangebot ändern/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Anfrage zurückziehen/ })).toBeTruthy();
  });

  it("US-SOZ-10 the requester's card with the action has one tinted change button of 44 px and still one withdraw", () => {
    const counter = { token: async () => "t", load: vi.fn(), onSend: vi.fn() };
    render(
      <SwapCard
        s={side({ role: "recipient" })}
        busy={false}
        counter={counter as never}
        onAnswer={vi.fn()}
        onHandover={vi.fn()}
      />,
    );
    const change = screen.getByRole("button", { name: /^Gegenangebot ändern/ });
    expect(change.className).toContain("min-h-[44px]");
    expect(screen.getAllByRole("button", { name: /Anfrage zurückziehen/ })).toHaveLength(1);
  });
});

describe("US-QS-15 SG-TYPE-05 the facts line of a swap card breaks only between its parts (issue 2640)", () => {
  it("US-QS-15 at 360 px the friend, the type and the mode are one part each, and the text of the line is the same", () => {
    setViewportWidth(360);
    show();
    const parts = Array.from(document.querySelectorAll<HTMLElement>("[data-meta-part]"));
    expect(parts.map((p) => plain(p.textContent))).toEqual(["Ben ·", "Steckling ·", "Tauschen"]);
    for (const part of parts)
      expect(part.className.split(" ")).toEqual(
        expect.arrayContaining(["inline-block", "max-w-full", "align-top"]),
      );
    expect(plain(parts[0]?.parentElement?.textContent)).toBe("Ben · Steckling · Tauschen");
  });

  it("US-QS-15 a line of the card with no ' · ' stays one plain text", () => {
    setViewportWidth(360);
    show({ counterName: "Mein Haworthia" });
    expect(
      screen.getByText("Gegenangebot: Mein Haworthia").querySelector("[data-meta-part]"),
    ).toBeNull();
  });
});
