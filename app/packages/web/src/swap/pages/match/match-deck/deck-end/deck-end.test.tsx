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

function show(props: { requested?: number; later?: number; declined?: number; calm?: boolean }) {
  const dispatch = vi.fn();
  const s = initialDeck([], entries(props.later ?? 0, props.declined ?? 0), props.requested ?? 0);
  const view = render(
    <MemoryRouter>
      <End
        calm={props.calm ?? false}
        s={s}
        undo={vi.fn()}
        lists={
          <h2 id="declined-title" tabIndex={-1}>
            Abgelehnt · {props.declined ?? 0} Angebote
          </h2>
        }
        dispatch={dispatch}
        heading={null}
      />
    </MemoryRouter>,
  );
  return { dispatch, ...view };
}

/** The meta line under the title: the paragraph whose parts are the counts. */
const metaLine = (container: HTMLElement) =>
  container.querySelector("p[data-end-counts]") as HTMLElement | null;

describe("US-TAU-02 · F-0283 the end card: title, one meta line, one action, one line of description", () => {
  it("US-TAU-02 the title is 'Für jetzt durch' and the description says that new offers come by themselves", () => {
    show({ requested: 1 });
    expect(screen.getByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    expect(screen.getByText("Neue Angebote erscheinen hier von selbst.")).toBeTruthy();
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
    expect(document.body.textContent).not.toMatch(/angefragt|für später|abgelehnt/);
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
    expect(screen.queryByRole("button", { name: "Später ansehen" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Abgelehnte ansehen" })).toBeNull();
  });

  it("US-TAU-02 without a request but with cards for later the action is 'Später ansehen' and shows those cards again", async () => {
    const { container, dispatch } = show({ later: 2, declined: 1 });
    const action = screen.getByRole("button", { name: "Später ansehen" });
    expect(filledIn(container)).toEqual([action]);
    expect(screen.queryByRole("link", { name: "Anfragen ansehen" })).toBeNull();
    await userEvent.click(action);
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: "again" });
  });

  it("US-TAU-02 with only declined offers the action is 'Abgelehnte ansehen': it scrolls to the declined list and moves the focus to its heading", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    try {
      const { container } = show({ declined: 2 });
      const action = screen.getByRole("button", { name: "Abgelehnte ansehen" });
      expect(filledIn(container)).toEqual([action]);
      await userEvent.click(action);
      const heading = document.getElementById("declined-title");
      expect(scroll).toHaveBeenCalledWith({ block: "start" });
      expect(scroll.mock.instances).toEqual([heading]);
      expect(document.activeElement).toBe(heading);
    } finally {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("US-TAU-02 without scrollIntoView (jsdom) the focus still moves to the declined list", async () => {
    show({ declined: 1 });
    await userEvent.click(screen.getByRole("button", { name: "Abgelehnte ansehen" }));
    expect(document.activeElement).toBe(document.getElementById("declined-title"));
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
