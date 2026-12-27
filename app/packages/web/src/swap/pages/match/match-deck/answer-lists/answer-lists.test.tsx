// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import type { MatchEntry } from "@pflanzendex/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import {
  expectInactiveOffline,
  goOffline,
  goOnline,
  OFFLINE_REASON,
} from "@/shared/testing/network-state";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnswerLists } from "./answer-lists";

const entry = (extra: Partial<MatchEntry> = {}): MatchEntry =>
  ({
    offerId: "o1",
    answer: "later",
    answeredOn: "2026-10-12",
    speciesLatin: "Aloe vera",
    speciesGerman: "Echte Aloe",
    giverName: "Ben",
    state: "open",
    card: null,
    ...extra,
  }) as MatchEntry;

const show = (entries: MatchEntry[], laterAction = true) =>
  render(
    <MemoryRouter>
      <AnswerLists
        entries={entries}
        laterAction={laterAction}
        busy={false}
        onShowLater={vi.fn()}
        onReconsider={vi.fn()}
        onRemove={vi.fn()}
      />
    </MemoryRouter>,
  );

beforeEach(() => setViewportWidth(360));
afterEach(cleanup);

describe("US-QS-15 SG-TYPE-05 the line of an answered offer breaks only between its parts (issue 2640)", () => {
  it("US-QS-15 at 360 px the offer and the date are one part each, so the date never breaks inside", () => {
    show([entry()]);
    const item = within(
      screen.getByRole("heading", { name: /Später ansehen/ }).closest("section") as HTMLElement,
    ).getByRole("listitem");
    const parts = Array.from(item.querySelectorAll<HTMLElement>("[data-meta-part]"));
    expect(parts.map((p) => plain(p.textContent))).toEqual([
      "Echte Aloe (Aloe vera) von Ben ·",
      "12.10.2026",
    ]);
    for (const part of parts)
      expect(part.className.split(" ")).toEqual(
        expect.arrayContaining(["inline-block", "max-w-full", "align-top"]),
      );
    // The text is the one of the line before the split (WCAG 2.5.3).
    expect(plain(parts[0]?.parentElement?.textContent)).toBe(
      "Echte Aloe (Aloe vera) von Ben · 12.10.2026",
    );
    // US-QS-32 · SG-TYPE-06: the scientific name in italics, the German name upright.
    expect(within(item).getByText("Aloe vera").tagName).toBe("I");
  });

  it("US-QS-15 the line of a declined offer is split the same way", () => {
    show([entry({ answer: "no", speciesGerman: null, giverName: null })]);
    const section = screen.getByRole("heading", { name: /Abgelehnt/ }).closest("section");
    // The heading is split into parts too (its dot ends a line, never starts one): the line of the offer is the list item.
    const item = within(section as HTMLElement).getByRole("listitem");
    const parts = Array.from(item.querySelectorAll<HTMLElement>("[data-meta-part]"));
    expect(parts.map((p) => plain(p.textContent))).toEqual([
      "Aloe vera von einem Freund ·",
      "12.10.2026",
    ]);
    expect(within(item).getByText("Aloe vera").tagName).toBe("I");
    // The button keeps the short name of the offer.
    expect(
      within(item).getByRole("button", { name: /: Aloe vera von einem Freund$/ }),
    ).toBeTruthy();
  });
});

describe("US-TAU-06 · F-0280 an empty list is one quiet line, a list with entries has a counted heading", () => {
  it("US-TAU-06 two empty lists show two quiet lines, without a frame, a heading or an explanation", () => {
    const { container } = show([]);
    expect(screen.getByText("Mit „Später“ legst du eine Karte hier ab.")).toBeTruthy();
    expect(screen.getByText("Mit „Ablehnen“ legst du eine Karte hier ab.")).toBeTruthy();
    expect(container.querySelectorAll("section, [role='region'], h2")).toHaveLength(0);
    expect(container.querySelector("[class*='border']")).toBeNull();
    // The long explanations are in the help of the deck, not in the empty list.
    expect(container.textContent).not.toMatch(/nächsten Tag|überlegen/);
  });

  it("US-TAU-06 P-09 each empty list names the button that puts a card there, and has no button of its own", () => {
    show([]);
    expect(screen.getByText("Mit „Später“ legst du eine Karte hier ab.")).toBeTruthy();
    expect(screen.getByText("Mit „Ablehnen“ legst du eine Karte hier ab.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("US-TAU-06 a list with entries has a framed section whose heading counts the offers: 'Später ansehen · 2 Angebote'", () => {
    show([entry(), entry({ offerId: "o2" })]);
    const heading = screen.getByRole("heading", { name: /^Später ansehen/ });
    expect(plain(heading.textContent)).toBe("Später ansehen · 2 Angebote");
    expect(screen.getByRole("region", { name: /^Später ansehen/ })).toBeTruthy();
    // The other list stays empty: its quiet line, no section.
    expect(screen.getByText("Mit „Ablehnen“ legst du eine Karte hier ab.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: /^Abgelehnt/ })).toBeNull();
  });

  it("US-TAU-06 SG-FMT-03 one offer reads '1 Angebot', and the number never breaks from its word", () => {
    show([entry({ answer: "no" })]);
    const heading = screen.getByRole("heading", { name: /^Abgelehnt/ });
    expect(plain(heading.textContent)).toBe("Abgelehnt · 1 Angebot");
    expect(heading.textContent).toContain("1 Angebot");
  });

  it("US-TAU-06 P-09 both lists with entries keep their buttons and the empty one says nothing more than its line", () => {
    show([entry(), entry({ offerId: "o2", answer: "no" })]);
    expect(screen.getByRole("region", { name: /^Später ansehen/ })).toBeTruthy();
    expect(screen.getByRole("region", { name: /^Abgelehnt/ })).toBeTruthy();
    expect(screen.queryByText("Mit „Später“ legst du eine Karte hier ab.")).toBeNull();
    expect(screen.queryByText("Mit „Ablehnen“ legst du eine Karte hier ab.")).toBeNull();
  });
});

describe("US-QS-32 issue 2769 item 7 the cards for later have one action under one name", () => {
  const withCard = entry({ card: { offerId: "o1" } as MatchEntry["card"] });

  it("US-QS-32 SG-COPY-03 the list's button is 'Diese Karten jetzt ansehen', and no button carries the name of the list heading", () => {
    show([withCard]);
    const region = within(screen.getByRole("region", { name: /^Später ansehen/ }));
    expect(region.getByRole("button", { name: "Diese Karten jetzt ansehen" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Später ansehen/ })).toBeNull();
  });

  it("US-QS-32 SG-STATE-01 the list leaves its button out where the end card carries the same action, and keeps the rows", () => {
    show([withCard], false);
    expect(screen.queryByRole("button", { name: "Diese Karten jetzt ansehen" })).toBeNull();
    expect(screen.getByRole("region", { name: /^Später ansehen/ })).toBeTruthy();
    expect(screen.getByRole("listitem")).toBeTruthy();
  });

  it("US-QS-32 issue 2769 item 2 the heading of the declined list is no focus target any more: no button leads to it", () => {
    show([entry({ answer: "no" })]);
    const heading = screen.getByRole("heading", { name: /^Abgelehnt/ });
    expect(heading.getAttribute("tabindex")).toBeNull();
  });
});

/** The lists as the deck holds them: an action removes its row once it is saved. */
function Lists(props: { entries: MatchEntry[] }) {
  const [entries, setEntries] = useState(props.entries);
  const drop = (offerId: string) => setEntries((all) => all.filter((e) => e.offerId !== offerId));
  return (
    <AnswerLists
      entries={entries}
      busy={false}
      onShowLater={vi.fn()}
      onReconsider={drop}
      onRemove={drop}
    />
  );
}

const ended = (offerId: string, speciesGerman: string) =>
  entry({ offerId, speciesGerman, state: "unavailable" });
const action = (name: RegExp) => screen.getByRole("button", { name });

describe("US-TAU-06 · SC 2.4.3 removing a row of the lists keeps the focus near it (issue 3241)", () => {
  const drawn = (entries: MatchEntry[]) =>
    render(
      <MemoryRouter>
        <main>
          <Lists entries={entries} />
        </main>
      </MemoryRouter>,
    );

  it("US-TAU-06 the action of the next row takes the focus of a removed row", async () => {
    drawn([ended("o1", "Echte Aloe"), ended("o2", "Fensterblatt")]);
    action(/entfernen.*Echte Aloe/).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(document.activeElement).toBe(action(/entfernen.*Fensterblatt/)));
  });

  it("US-TAU-06 with its list empty, a control of the other list takes it", async () => {
    drawn([ended("o1", "Echte Aloe"), entry({ offerId: "o2", answer: "no" })]);
    action(/entfernen/).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(document.activeElement).toBe(action(/Wieder ansehen/)));
  });

  it("US-TAU-06 a button whose write runs keeps the focus and does nothing on a second press", async () => {
    const onRemove = vi.fn();
    render(
      <MemoryRouter>
        <AnswerLists
          entries={[ended("o1", "Echte Aloe")]}
          busy
          onShowLater={vi.fn()}
          onReconsider={vi.fn()}
          onRemove={onRemove}
        />
      </MemoryRouter>,
    );
    const remove = action(/entfernen/);
    remove.focus();
    await userEvent.keyboard("{Enter}");
    expect(onRemove).not.toHaveBeenCalled();
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    expect(remove.hasAttribute("disabled")).toBe(false);
  });
});

describe("US-QS-30 · US-TAU-06 the actions of the answer lists need a connection", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · offline every row action is inactive with one reason for its list, and sends nothing", async () => {
    const onReconsider = vi.fn();
    render(
      <MemoryRouter>
        <AnswerLists
          entries={[entry({ answer: "no" }), entry({ offerId: "o2", answer: "no" })]}
          busy={false}
          onShowLater={vi.fn()}
          onReconsider={onReconsider}
          onRemove={vi.fn()}
        />
      </MemoryRouter>,
    );
    const actions = screen.getAllByRole("button", { name: /^Wieder ansehen/ });
    goOffline();
    for (const action of actions) expectInactiveOffline(action);
    expect(screen.getAllByText(OFFLINE_REASON)).toHaveLength(1);
    await userEvent.click(actions[0] as HTMLElement);
    expect(onReconsider).not.toHaveBeenCalled();
    goOnline();
    await userEvent.click(actions[0] as HTMLElement);
    expect(onReconsider).toHaveBeenCalledWith("o1");
  });

  it("US-QS-30 · a list without an action gives no reason", () => {
    show([entry()]);
    goOffline();
    expect(screen.queryByText(OFFLINE_REASON)).toBeNull();
  });
});
