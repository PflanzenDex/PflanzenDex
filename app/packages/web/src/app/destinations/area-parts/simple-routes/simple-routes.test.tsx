// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClientProvider } from "@tanstack/react-query";
import { prefetchHints } from "@/app/flows";
import { entry, list, server } from "@/catalog/review/review.test-helpers";
import { createQueryClient } from "@/shared/data";

vi.mock("@/app/destinations/today-area/today-area", () => ({
  TodayArea: () => <p>START</p>,
}));

import { AppRoutes } from "@/app/routes";

const renderAt = (path: string, features?: { social: boolean }, client = createQueryClient()) =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes
          api="http://api.test"
          session={{ token: async () => "tok" } as never}
          account={{ id: "1", ...(features ? { features } : {}) } as never}
          onOpen={() => undefined}
          handOver={{} as never}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-DEV-06 routes of the function group social", () => {
  it("US-DEV-06 · US-QS-32 Freunde, a friend's collection and the exchange show the not-found view while social is off", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 404 })),
    );
    for (const path of [
      "/friends",
      "/friends/exchange",
      "/friends/match",
      "/friends/requests",
      "/friends/news",
      "/friends/help",
      "/friends/abc",
      "/friends/abc/devices",
    ]) {
      renderAt(path, { social: false });
      expect(
        await screen.findByRole("heading", { level: 2, name: "Diese Seite gibt es nicht" }),
        path,
      ).toBeTruthy();
      cleanup();
    }
  });

  it("US-SOZ-14 SP-10 while social is off, the page 'Was Freunde sehen' and its photo switches are not offered", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response("{}", { status: 404 }));
    vi.stubGlobal("fetch", fetchFn);
    renderAt("/friends/sharing", { social: false });
    expect(
      await screen.findByRole("heading", { level: 2, name: "Diese Seite gibt es nicht" }),
    ).toBeTruthy();
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
    expect(screen.queryByText("Was Freunde sehen")).toBeNull();
    // Nothing of the sharing is read either: the stored choices stay and apply again when social is switched on.
    expect(fetchFn.mock.calls.some(([url]) => String(url).includes("/sharing"))).toBe(false);
  });

  it("US-DEV-06 without a state or with social on, /friends opens the friends page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () => new Response(JSON.stringify({ friends: [], requests: [] }), { status: 200 }),
      ),
    );
    renderAt("/friends");
    expect(await screen.findByRole("heading", { name: /Freunde/ })).toBeTruthy();
    expect(screen.queryByText("START")).toBeNull();
  });
});

describe("US-VAR-01 the review case route", () => {
  it("US-VAR-01 gives the source of a trade name its link, as the species page does", async () => {
    server(
      list([
        entry({
          tradeNames: [
            {
              name: "Monstera Galaxy",
              source: {
                source: "shop",
                link: "https://shop.example/monstera",
                license: "CC BY 4.0",
                retrievedOn: "2026-10-01",
              },
              fromName: null,
            },
          ],
        }),
      ]),
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/review/c1"]}>
          <AppRoutes
            api="http://api.test"
            session={{ token: async () => "tok" } as never}
            account={{ id: "1", reviewer: true } as never}
            onOpen={() => undefined}
            handOver={{} as never}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const link = await screen.findByRole("link", { name: "Händler" });
    expect(link.getAttribute("href")).toBe("https://shop.example/monstera");
    expect(link.getAttribute("target")).toBe("_blank");
  });
});

describe("US-TAU-02 · US-ONB-07 the first match deck names its gestures", () => {
  const offer = {
    ownerName: "Ben",
    offerId: "o1",
    specimenId: "s1",
    type: "cutting",
    mode: "swap",
    wish: "Ein Ableger",
    note: null,
    offeredAt: "2026-10-08T10:00:00.000Z",
    photosShared: false,
    specimenName: "Ableger",
    speciesLatin: "Aloe vera",
    speciesGerman: "Echte Aloe",
    health: { treatmentOpen: false, lastTreated: null },
    phase: "dormancy",
    lack: true,
    onWishlist: true,
    requested: false,
    reasons: [{ kind: "wishlist", species: "Aloe vera", reasoning: null }],
    imageUrl: null,
    imageSourceUrl: null,
  };
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  /**
   * The server: one offer in the deck and the hint state of the account (`hint` is the occasion it picks, or none); `hold`
   * keeps the answer about the hint back until it resolves.
   */
  function stubServer(hint: string | null, hold?: Promise<void>) {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        const u = new URL(String(url));
        calls.push(`${init?.method ?? "GET"} ${u.pathname}${u.search}`);
        if (u.pathname === "/exchange/match")
          return answer({ cards: [offer, { ...offer, offerId: "o2" }], entries: [], empty: null });
        if (u.pathname === "/onboarding/hints") {
          await hold;
          return answer({ hint, guideEnded: false });
        }
        if (u.pathname.startsWith("/onboarding/hints/")) return answer({});
        if (u.pathname.endsWith("/answer")) return answer({ answeredOn: "2026-10-18" });
        return answer({}, 404);
      }),
    );
    return calls;
  }

  /** The match deck drawn with the answer about the hint and the note's code in hand, as after a first visit (issue 3275). */
  async function openedMatch() {
    const client = createQueryClient();
    await prefetchHints(client, "http://api.test", async () => "tok", ["match_gestures"]);
    renderAt("/friends/match", undefined, client);
  }

  it("US-TAU-02 the match deck asks for its own occasion alone, and its note stands above the card", async () => {
    const calls = stubServer("match_gestures");
    await openedMatch();
    const note = await screen.findByRole("status", { name: "Hinweis" });
    // The match deck names the words of its own buttons: Anfragen, Ablehnen, Später (issue 2720).
    expect(note.querySelector("p")?.textContent).toBe(
      "Wischen: rechts Anfragen, links Ablehnen, hoch Später. Hoch ist kein stärkeres Ja.",
    );
    expect(Array.from(note.querySelectorAll("li"), (chip) => chip.textContent)).toEqual([
      "Ablehnen",
      "Später",
      "Anfragen",
    ]);
    const card = await screen.findByRole("article");
    expect(note.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const asked = calls.filter((c) => c.startsWith("GET /onboarding/hints"));
    expect(asked.map((c) => decodeURIComponent(c))).toEqual([
      expect.stringContaining("applicable=match_gestures"),
    ]);
  });

  it("US-TAU-02 answering the first card dismisses the note of the match deck, and only that one", async () => {
    const calls = stubServer("match_gestures");
    await openedMatch();
    await screen.findByRole("status", { name: "Hinweis" });
    await userEvent.click(await screen.findByRole("button", { name: /^Ablehnen:/ }));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull());
    expect(await screen.findByText("Karte 2 von 2")).toBeTruthy();
    expect(calls.filter((c) => c.startsWith("PUT /onboarding/hints/"))).toEqual([
      "PUT /onboarding/hints/match_gestures",
      "PUT /onboarding/hints/match_gestures",
    ]);
  });

  it("US-TAU-02 a dismissal on the Discover deck does not hide it: the server picks the occasion of this deck only", async () => {
    stubServer("deck_gestures");
    await openedMatch();
    expect(await screen.findByRole("article")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
  });

  it("US-TAU-02 a card answered before the answer about the hint arrives: the note never shows, and only its dismissal is stored", async () => {
    let release: () => void = () => undefined;
    const calls = stubServer("match_gestures", new Promise<void>((r) => (release = r)));
    renderAt("/friends/match");
    await userEvent.click(await screen.findByRole("button", { name: /^Ablehnen:/ }));
    expect(await screen.findByText("Karte 2 von 2")).toBeTruthy();
    release();
    await waitFor(() =>
      expect(calls.filter((c) => c.startsWith("PUT /onboarding/hints/"))).toEqual([
        "PUT /onboarding/hints/match_gestures",
      ]),
    );
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
  });
});
