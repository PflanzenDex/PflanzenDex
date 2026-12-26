// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/shared/data";
import type { DeckNote } from "@/shared/patterns/elements/swipe-card/deck-note";
import { hintsKey, type GestureOccasion } from "../hint-api";
import { prefetchHints } from "../context-hint/context-hint";
import { DeckNoteHost } from "./deck-note-host";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

/**
 * The hint state of the account: `due` is the one occasion the server picks; the writes answer at once with `write`.
 * `hold` keeps the answer to the question back until it resolves.
 */
function server(due: string | null, status = 200, write = 200, hold?: Promise<void>) {
  const calls: { method: string; path: string; search: string; body: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      calls.push({
        method: init?.method ?? "GET",
        path: u.pathname,
        search: u.search,
        body: typeof init?.body === "string" ? init.body : "",
      });
      if (u.pathname === "/onboarding/hints") {
        await hold;
        return status === 200
          ? response(200, { hint: due, guideEnded: false })
          : response(status, { error: { code: "server.error" } });
      }
      return response(write, { occasion: u.pathname.split("/").at(-1) });
    }),
  );
  return calls;
}

const token = async () => "tok";

/** A stand-in for a deck: its note above its cards, and a button that decides a card. */
function Deck(props: { deck: DeckNote }): ReactNode {
  return (
    <div>
      <div data-testid="above-the-stack">{props.deck.note}</div>
      <p>Die Karten</p>
      <button type="button" onClick={props.deck.decided}>
        Karte entscheiden
      </button>
    </div>
  );
}

const host = (occasion: GestureOccasion, client = createQueryClient()) => (
  <QueryClientProvider client={client}>
    <MemoryRouter>
      <DeckNoteHost api="http://api" token={token} occasion={occasion}>
        {(deck) => <Deck deck={deck} />}
      </DeckNoteHost>
    </MemoryRouter>
  </QueryClientProvider>
);

/** The deck opens with its answer and the note's code in hand: the next time it is drawn after a first visit (issue 3275). */
async function opened(occasion: GestureOccasion) {
  const client = createQueryClient();
  await prefetchHints(client, "http://api", token, [occasion]);
  return render(host(occasion, client));
}

const asked = (calls: ReturnType<typeof server>) =>
  calls.filter((c) => c.method === "GET").map((c) => decodeURIComponent(c.search));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-ENT-01 · US-TAU-02 · US-ONB-07 the host of the gesture note of a deck", () => {
  it.each(["deck_gestures", "match_gestures"] as const)(
    "US-ENT-01 · US-TAU-02 the deck of %s asks only for its own occasion, and its note stands above the cards",
    async (occasion) => {
      const calls = server(occasion);
      await opened(occasion);
      const note = screen.getByRole("status", { name: "Hinweis" });
      expect(note.parentElement?.getAttribute("data-testid")).toBe("above-the-stack");
      // Each deck's note names the words of its own buttons, and the other deck's words stand nowhere in it (issue 2720).
      const own = occasion === "deck_gestures" ? "Wünschen" : "Anfragen";
      const other = occasion === "deck_gestures" ? "Anfragen" : "Wünschen";
      expect(note.querySelector("p")?.textContent).toContain("Hoch ist kein stärkeres Ja.");
      expect(note.querySelector("p")?.textContent).toContain(`rechts ${own}`);
      expect(note.textContent).not.toContain(other);
      const gets = asked(calls);
      expect(gets).toHaveLength(1);
      expect(gets[0]).toContain(`applicable=${occasion}`);
      expect(gets[0]).not.toContain(
        occasion === "deck_gestures" ? "match_gestures" : "deck_gestures",
      );
      expect(screen.getByText("Die Karten")).toBeTruthy();
    },
  );

  it("US-ENT-01 · US-TAU-02 the note is shown once as 'shown' (it starts its 7 days) for its own occasion", async () => {
    const calls = server("deck_gestures");
    await opened("deck_gestures");
    screen.getByRole("status", { name: "Hinweis" });
    await waitFor(() =>
      expect(calls.filter((c) => c.method === "PUT").map((c) => `${c.path} ${c.body}`)).toEqual([
        expect.stringMatching(/^\/onboarding\/hints\/deck_gestures .*"state":"shown"/),
      ]),
    );
  });

  it("US-ONB-07 · US-ENT-01 · US-TAU-02 a deck drawn before its answer shows no note on that visit; a decided card then stores only the dismissal (issue 3275)", async () => {
    const calls = server("deck_gestures");
    const client = createQueryClient();
    render(host("deck_gestures", client));
    await waitFor(() => expect(client.getQueryData(hintsKey(["deck_gestures"]))).toBeDefined());
    await act(() => new Promise<void>((done) => setTimeout(done, 20)));
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
    expect(calls.filter((c) => c.method === "PUT")).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Karte entscheiden" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PUT")?.body).toContain('"state":"dismissed"');
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
  });

  it("US-ONB-07 · P-10 no note when the server picks none (calm mode, style many, dismissed, 7 days), and the deck shows as before", async () => {
    server(null);
    await opened("deck_gestures");
    expect(await screen.findByText("Die Karten")).toBeTruthy();
    expect(screen.getByTestId("above-the-stack").textContent).toBe("");
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
  });

  it("US-ENT-01 · US-TAU-02 a dismissal on the other deck does not show its note here: only the own occasion counts", async () => {
    server("match_gestures");
    await opened("deck_gestures");
    expect(await screen.findByText("Die Karten")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
  });

  it("US-ENT-01 · P-10 a failed load of the hint fails open: no note, the deck works as before", async () => {
    server(null, 500);
    render(host("deck_gestures"));
    await userEvent.click(await screen.findByRole("button", { name: "Karte entscheiden" }));
    expect(screen.getByText("Die Karten")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-ENT-01 · US-TAU-02 the first decided card dismisses the note for the account, and it does not return", async () => {
    const calls = server("deck_gestures");
    await opened("deck_gestures");
    screen.getByRole("status", { name: "Hinweis" });
    await userEvent.click(screen.getByRole("button", { name: "Karte entscheiden" }));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull());
    const dismissals = calls.filter((c) => c.method === "PUT" && c.body.includes('"dismissed"'));
    expect(dismissals.map((c) => c.path)).toEqual(["/onboarding/hints/deck_gestures"]);
    // A second decided card stores nothing more.
    await userEvent.click(screen.getByRole("button", { name: "Karte entscheiden" }));
    expect(calls.filter((c) => c.method === "PUT" && c.body.includes('"dismissed"'))).toHaveLength(
      1,
    );
  });

  it("US-ENT-01 · US-TAU-02 a card decided before the answer of the hint arrives: no note is shown, and only the dismissal is stored", async () => {
    let release: () => void = () => undefined;
    const calls = server("deck_gestures", 200, 200, new Promise<void>((r) => (release = r)));
    render(host("deck_gestures"));
    await userEvent.click(await screen.findByRole("button", { name: "Karte entscheiden" }));
    release();
    await waitFor(() => expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1));
    expect(calls.filter((c) => c.method === "PUT").map((c) => `${c.path} ${c.body}`)).toEqual([
      expect.stringMatching(/^\/onboarding\/hints\/deck_gestures .*"state":"dismissed"/),
    ]);
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
  });

  it("US-ENT-01 · P-10 when the dismissal cannot be stored the note stays and says so; the next decided card and the close icon try again", async () => {
    const calls = server("deck_gestures", 200, 500);
    await opened("deck_gestures");
    screen.getByRole("status", { name: "Hinweis" });
    await userEvent.click(screen.getByRole("button", { name: "Karte entscheiden" }));
    expect((await screen.findByRole("alert")).textContent).toContain("nicht sichern");
    expect(screen.getByRole("status", { name: "Hinweis" })).toBeTruthy();
    const dismissals = () =>
      calls.filter((c) => c.method === "PUT" && c.body.includes('"dismissed"'));
    expect(dismissals()).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Karte entscheiden" }));
    await waitFor(() => expect(dismissals()).toHaveLength(2));
    await userEvent.click(screen.getByRole("button", { name: "Hinweis schließen" }));
    await waitFor(() => expect(dismissals()).toHaveLength(3));
  });
});
