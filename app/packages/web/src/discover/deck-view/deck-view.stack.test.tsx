// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorText } from "@/shared/lib/error-text";
import { todayLocal } from "@/shared/data";
import { DECK_POSITION_KEY, forgetDeckPositions } from "@/shared/platform/browser/deck-position";
import { readDeckCards } from "@/shared/platform/browser/deck-position.cards";
import { renderInRouter as render } from "@/shared/testing/render-in-router/render-in-router";
import {
  API,
  ALL_DECIDED,
  cardsNamed,
  drag,
  measuredCards,
  refusal,
  response,
  slow,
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
  localStorage.clear();
});

const view = <DeckView api={API} token={token} />;
const own = (account: string, zone?: number) => (
  <DeckView api={API} token={token} account={account} zone={zone} />
);
/** The view as a tab: the query client stays while the view is gone. */
const Tab = (props: { open: boolean }) => (props.open ? view : null);

const button = (name: string) => screen.getByRole("button", { name });
const front = (name: string) => screen.findByRole("heading", { name });
/** The title of a card under a refusal card: it is on the screen, but no control of it and no name is read. */
const covered = (name: string) => screen.findByRole("heading", { name, hidden: true });
const alert = () => screen.findByRole("alert");
/** A read after the first one finds nothing more. */
const readsOnce = () => {
  let reads = 0;
  const nothing = { suggestions: [], empty: ALL_DECIDED, zoneFilter: null, more: false };
  return () => (reads++ === 0 ? undefined : Promise.resolve(response(200, nothing)));
};
const click = (name: string) => userEvent.click(button(name));
const below = () => document.querySelector('[data-level="1"] h2')?.textContent;
/** The result line: a scientific name stands in italics, so the sentence is read as a whole. */
const line = () => document.querySelector("[data-decision-line]")?.textContent ?? "";
/** The answer of a write that failed. */
const failure = () =>
  new Response(JSON.stringify({ error: { code: "system.unexpected" } }), { status: 500 });

async function open(count = 8, over: ServerOverrides = {}) {
  const server = stackServer(cardsNamed(count), over);
  const rendered = render(view);
  await front("Art 01");
  return { server, ...rendered };
}

describe("US-ENT-12 the next cards are read ahead, the cards in hand stay", () => {
  it("US-ENT-12 reads again once the write is in, with the held cards in hold, and only appends", async () => {
    const { server } = await open();
    await click("Wünschen");
    await waitFor(() => expect(server.reads).toHaveLength(2));
    const asked = server.reads[1]?.searchParams ?? new URLSearchParams();
    expect(asked.getAll("hold")).toEqual(["Art 02", "Art 03"]);
    expect(asked.get("limit")).toBe("1");
    expect(await front("Art 02")).toBeTruthy();
    expect(below()).toBe("Art 03");
  });

  it("US-ENT-12 the cards in hand never change or reorder, whatever a later read answers", async () => {
    let reads = 0;
    await open(8, {
      read: () => {
        reads += 1;
        return reads === 1
          ? undefined
          : response(200, {
              suggestions: [suggestion("Art 99"), suggestion("Art 98")],
              empty: null,
              zoneFilter: null,
              more: true,
            });
      },
    });
    await click("Später");
    await waitFor(() => expect(reads).toBe(2));
    expect(await front("Art 02")).toBeTruthy();
    expect(below()).toBe("Art 03");
  });

  it("US-ENT-12 a failed read with cards left is silent and is read again with the next decision", async () => {
    let reads = 0;
    const { server } = await open(8, {
      read: () => {
        reads += 1;
        return reads === 2 ? refusal(500, "system.unexpected") : undefined;
      },
    });
    await click("Später");
    await waitFor(() => expect(server.reads).toHaveLength(2));
    expect(screen.queryByText(errorText("system.unexpected"))).toBeNull();
    await front("Art 02");
    await click("Später");
    await waitFor(() => expect(server.reads).toHaveLength(3));
    expect(server.reads[2]?.searchParams.get("limit")).toBe("2");
  });

  it("US-ENT-12 with no card left while the read runs, the stack shows the loading state, then the next card", async () => {
    const wait = slow();
    let reads = 0;
    await open(2, {
      read: () => {
        reads += 1;
        return reads === 2 ? wait.promise : undefined;
      },
    });
    await click("Später");
    await front("Art 02");
    await click("Später");
    expect(await screen.findByText("Vorschläge werden geladen …")).toBeTruthy();
    wait.end(
      new Response(
        JSON.stringify({
          suggestions: [suggestion("Art 50")],
          empty: null,
          zoneFilter: null,
          more: false,
        }),
      ),
    );
    expect(await front("Art 50")).toBeTruthy();
  });

  it("US-ENT-12 a failed read with no card left shows the error with 'Erneut versuchen' (P-10)", async () => {
    let reads = 0;
    stackServer(cardsNamed(3), {
      read: () => {
        reads += 1;
        return reads === 1 ? refusal(500, "system.unexpected") : undefined;
      },
    });
    render(view);
    expect(await screen.findByText(errorText("system.unexpected"))).toBeTruthy();
    await click("Erneut versuchen");
    expect(await front("Art 01")).toBeTruthy();
  });

  it("US-ENT-12 'more: false' is not the end: only 'empty' ends the stack, with its next step (P-09)", async () => {
    await open(2);
    await click("Wünschen");
    await front("Art 02");
    expect(screen.queryByText(ALL_DECIDED.text)).toBeNull();
    await click("Kein Interesse");
    expect(await screen.findByText(ALL_DECIDED.text)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Art vorschlagen" })).toBeTruthy();
    expect(screen.queryByText("Für heute durch")).toBeNull();
    expect(screen.queryByRole("button", { name: "Neuer Stapel" })).toBeNull();
  });

  it("US-ENT-12 the stack shows no position and no count", async () => {
    await open();
    expect(document.body.textContent).not.toMatch(/Karte \d+ von|\d+ von \d+/);
  });
});

describe("US-ENT-12 a decision moves on at once and is written behind", () => {
  it("US-ENT-12 the next card is in front while the write is on its way", async () => {
    const wait = slow();
    const { server } = await open(4, { decide: () => wait.promise });
    await click("Wünschen");
    expect(await front("Art 02")).toBeTruthy();
    expect(server.posts).toHaveLength(1);
  });

  it("US-ENT-12 the writes go one after another, in the order made", async () => {
    const first = slow();
    let calls = 0;
    const { server } = await open(4, {
      decide: () => {
        calls += 1;
        return calls === 1 ? first.promise : undefined;
      },
    });
    await click("Wünschen");
    await front("Art 02");
    await click("Kein Interesse");
    await front("Art 03");
    expect(server.posts.map((p) => p.species)).toEqual(["Art 01"]);
    first.end(new Response(JSON.stringify({ decision: "yes", saved: true })));
    await waitFor(() => expect(server.posts.map((p) => p.species)).toEqual(["Art 01", "Art 02"]));
  });

  it("US-ENT-12 · US-QS-03 'Später' is sent as later with an Idempotency-Key, and offers no 'Rückgängig'", async () => {
    const { server } = await open();
    await click("Später");
    await waitFor(() => expect(server.posts).toHaveLength(1));
    expect(server.posts[0]).toMatchObject({ species: "Art 01", decision: "later" });
    expect(server.posts[0]?.key).toBeTruthy();
    await waitFor(() => expect(line()).toBe("Art 01 übersprungen"));
    expect(screen.queryByRole("button", { name: "Rückgängig" })).toBeNull();
  });

  it("US-ENT-12 a second tap during the flight decides once", async () => {
    const { server } = await open();
    fireEvent.click(button("Wünschen"));
    fireEvent.click(button("Wünschen"));
    await front("Art 02");
    await waitFor(() => expect(server.posts).toHaveLength(1));
    expect(server.posts[0]?.species).toBe("Art 01");
  });

  it("US-ENT-12 a failed write brings its card back to the front under a refusal card, and ends its result line (P-10)", async () => {
    const wait = slow();
    const { server } = await open(4, { decide: () => wait.promise });
    await click("Wünschen");
    await front("Art 02");
    expect(line()).toContain("Art 01 auf der Wunschliste");
    wait.end(failure());
    expect((await alert()).textContent).toBe(errorText("system.unexpected"));
    expect((await covered("Art 01")).closest("[inert]")).not.toBeNull();
    expect(line()).not.toContain("Art 01");
    expect(below()).toBe("Art 02");
    // "Weiter" alone: nothing decides about the covered card.
    for (const gone of ["Wünschen", "Kein Interesse", "Später"])
      expect(screen.queryByRole("button", { name: gone })).toBeNull();
    await click("Weiter");
    expect(await front("Art 01")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(button("Wünschen")).toBeTruthy();
    expect(server.posts).toHaveLength(1);
  });

  it("US-ENT-12 · US-ENT-10 an arrow key passes the refusal card and decides nothing", async () => {
    const { server } = await open(4, { decide: () => Promise.resolve(failure()) });
    await click("Wünschen");
    await alert();
    button("Weiter").focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(await front("Art 01")).toBeTruthy();
    expect(server.posts).toHaveLength(1);
  });

  it("US-ENT-12 · P-10 a second refusal is a new alert, also with the same words", async () => {
    const waits = [slow(), slow()];
    let asked = 0;
    await open(4, { decide: () => waits[asked++]?.promise });
    await click("Wünschen");
    await front("Art 02");
    await click("Wünschen");
    await front("Art 03");
    waits[0]?.end(failure());
    const first = await alert();
    waits[1]?.end(failure());
    await waitFor(() => expect(screen.getByRole("alert")).not.toBe(first));
    expect(screen.getByRole("alert").textContent).toBe(first.textContent);
  });

  it("US-ENT-12 · P-10 with no card left the refusal is a banner under the empty state", async () => {
    await open(1, {
      decide: () => refusal(409, "discover.not_suggested"),
      read: readsOnce(),
    });
    await click("Wünschen");
    expect((await alert()).textContent).toBe(errorText("discover.not_suggested"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Art 01" })).toBeNull());
    expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
  });

  it("US-ENT-12 a species that is not suggested any more stays away, and the text says why", async () => {
    const { server } = await open(4, {
      decide: () => refusal(409, "discover.not_suggested"),
    });
    await click("Wünschen");
    expect(await screen.findByText(errorText("discover.not_suggested"))).toBeTruthy();
    expect(await covered("Art 02")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Art 01", hidden: true })).toBeNull();
    expect(line()).not.toContain("Art 01");
    await waitFor(() => expect(server.reads).toHaveLength(2));
  });

  it("US-ENT-12 'saved: false' offers no 'Rückgängig'", async () => {
    const { server } = await open(4, {
      decide: () => response(200, { decision: "yes", saved: false }),
    });
    await click("Wünschen");
    await front("Art 02");
    await waitFor(() => expect(server.reads).toHaveLength(2));
    expect(screen.queryByRole("button", { name: "Rückgängig" })).toBeNull();
  });

  it("US-ENT-04 · US-ENT-12 'Rückgängig' goes behind the write it takes back, and the card is on top again", async () => {
    const wait = slow();
    const { server } = await open(4, { decide: () => wait.promise });
    await click("Wünschen");
    await front("Art 02");
    await click("Rückgängig");
    expect(server.undos).toEqual([]);
    wait.end(new Response(JSON.stringify({ decision: "yes", saved: true })));
    await waitFor(() => expect(server.undos).toEqual(["Art 01"]));
    expect(await front("Art 01")).toBeTruthy();
    expect(below()).toBe("Art 02");
  });

  it("US-ENT-12 a write ends although the view is gone, and its refusal is there when the view comes back", async () => {
    const wait = slow();
    stackServer(cardsNamed(4), { decide: () => wait.promise });
    const { rerender } = render(<Tab open />);
    await front("Art 01");
    await click("Kein Interesse");
    await front("Art 02");
    rerender(<Tab open={false} />);
    wait.end(failure());
    await new Promise((done) => setTimeout(done, 20));
    rerender(<Tab open />);
    expect((await alert()).textContent).toBe(errorText("system.unexpected"));
    expect(await covered("Art 01")).toBeTruthy();
  });
});

describe("US-QS-30 · US-ENT-12 offline nothing is decided", () => {
  it("US-QS-30 offline no button and no swipe writes, 'Später' included, and the card stays", async () => {
    const online = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const unmeasure = measuredCards();
    const { server } = await open();
    for (const name of ["Wünschen", "Kein Interesse", "Später"]) {
      expect(button(name).getAttribute("aria-disabled")).toBe("true");
      await click(name);
    }
    const card = screen.getByRole("article");
    drag(card, -200, 5);
    await new Promise((done) => setTimeout(done, 400));
    expect(server.posts).toEqual([]);
    expect(screen.getByRole("heading", { name: "Art 01" })).toBeTruthy();
    online.mockReturnValue(true);
    fireEvent(window, new Event("online"));
    expect(button("Später").hasAttribute("aria-disabled")).toBe(false);
    drag(screen.getByRole("article"), -200, 5);
    await front("Art 02");
    unmeasure();
  });
});

describe("US-ENT-12 leaving and coming back shows the same card", () => {
  it("US-ENT-12 · US-QS-32 a tab switch keeps the cards in hand and reads nothing new", async () => {
    const server = stackServer(cardsNamed(8));
    const { rerender } = render(<Tab open />);
    await front("Art 01");
    await click("Später");
    await front("Art 02");
    await waitFor(() => expect(server.reads).toHaveLength(2));
    rerender(<Tab open={false} />);
    rerender(<Tab open />);
    expect(screen.getByRole("heading", { name: "Art 02" })).toBeTruthy();
    expect(server.reads).toHaveLength(2);
  });

  it("US-ENT-12 after a reload the same card is in front at once, from the device record", async () => {
    stackServer(cardsNamed(8));
    render(own("acc-1"));
    await front("Art 01");
    await click("Später");
    await front("Art 02");
    await waitFor(() => expect(readDeckCards("acc-1", todayLocal())).toHaveLength(3));
    cleanup();
    stackServer(cardsNamed(8), { read: () => slow().promise });
    render(own("acc-1"));
    expect(screen.getByRole("heading", { name: "Art 02" })).toBeTruthy();
  });

  it("US-ENT-12 a decision cut off by a reload comes back on top instead of being lost (P-10)", async () => {
    stackServer(cardsNamed(8), { decide: () => slow().promise });
    render(own("acc-1"));
    await front("Art 01");
    await click("Wünschen");
    await front("Art 02");
    cleanup();
    stackServer(cardsNamed(8), { read: () => slow().promise });
    render(own("acc-1"));
    expect(screen.getByRole("heading", { name: "Art 01" })).toBeTruthy();
  });

  it("US-ENT-12 · P-05 another account reads its own cards, and signing out forgets the record", async () => {
    stackServer(cardsNamed(8));
    render(own("acc-1"));
    await front("Art 01");
    await click("Später");
    await front("Art 02");
    cleanup();
    const other = stackServer(cardsNamed(8));
    render(own("acc-2"));
    expect(await front("Art 01")).toBeTruthy();
    expect(other.reads[0]?.searchParams.getAll("hold")).toEqual([]);
    cleanup();
    forgetDeckPositions();
    expect(readDeckCards("acc-1", todayLocal())).toBeNull();
    expect(readDeckCards("acc-2", todayLocal())).toBeNull();
  });

  it("US-ENT-12 · US-ENT-07 the stack of a zone is not kept on the device", async () => {
    stackServer(cardsNamed(8));
    render(own("acc-1", 3));
    await front("Art 01");
    await click("Später");
    await front("Art 02");
    expect(Object.keys(localStorage).filter((k) => k.startsWith(DECK_POSITION_KEY))).toEqual([]);
  });
});

describe("US-ENT-10 · US-ENT-12 the focus stays in the stack", () => {
  /** The page wraps the stack in a section; a focus outside of it stays where it was. */
  const inSection = async (over: ServerOverrides = {}) => {
    stackServer(cardsNamed(4), over);
    render(<section>{view}</section>);
    await front("Art 01");
  };

  it("US-ENT-10 a first view takes no focus, and after a decision the heading of the next card has it", async () => {
    await inSection();
    expect(document.activeElement).toBe(document.body);
    await click("Wünschen");
    const next = await front("Art 02");
    await waitFor(() => expect(document.activeElement).toBe(next));
  });

  it("US-ENT-10 · US-ENT-12 after a refused write the refusal card has the focus, and passing it gives it to the card", async () => {
    const wait = slow();
    await inSection({ decide: () => wait.promise });
    await click("Wünschen");
    await front("Art 02");
    wait.end(failure());
    const refused = await alert();
    await waitFor(() => expect(document.activeElement).toBe(refused));
    await click("Weiter");
    const back = await front("Art 01");
    await waitFor(() => expect(document.activeElement).toBe(back));
  });
});
