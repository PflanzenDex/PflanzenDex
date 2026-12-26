// @vitest-environment jsdom
import type { MatchCard } from "@pflanzendex/core";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, type InitialEntry } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { MatchCardPage } from "./match-card-page";

const card = (n: number, extra: Partial<MatchCard> = {}): MatchCard =>
  ({
    ownerName: `Ben${n}`,
    offerId: `o${n}`,
    specimenId: `s${n}`,
    type: "cutting",
    mode: "swap",
    wish: "Ein Ableger",
    note: "Gut bewurzelt",
    offeredAt: "2026-10-08T10:00:00.000Z",
    photosShared: false,
    specimenName: "Ableger",
    speciesLatin: `Aloe vera ${n}`,
    speciesGerman: `Echte Aloe ${n}`,
    health: { treatmentOpen: false, lastTreated: { reason: "Wollläuse", doneAt: "2026-09-10" } },
    phase: "dormancy",
    lack: true,
    onWishlist: true,
    requested: false,
    reasons: [{ kind: "wishlist", species: `Aloe vera ${n}`, reasoning: null }],
    imageUrl: null,
    imageSourceUrl: null,
    ...extra,
  }) as MatchCard;

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

/** The address of the router, so a test sees where the way back leads. */
function Where() {
  const { pathname } = useLocation();
  return <output data-testid="where">{pathname}</output>;
}

const where = () => screen.getByTestId("where").textContent;

/** The match page below `/friends/match`; a page the app pushed has an entry of the app below it. */
function show(offerId: string, entries: InitialEntry[] = [`/friends/match/card/${offerId}`]) {
  return render(
    <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
      <MatchCardPage api="http://api" token={token} offerId={offerId} />
      <Where />
    </MemoryRouter>,
  );
}

let fetchFn: ReturnType<typeof vi.fn<typeof fetch>>;
const serve = (body: unknown) => fetchFn.mockImplementation(async () => response(200, body));

beforeEach(() => {
  setViewportWidth(360);
  fetchFn = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchFn);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-TAU-01 · US-QS-32 the page of the details of a match card ('Mehr')", () => {
  it("US-QS-32 a page opened by its address loads the deck and shows the card as a page: the name is the one h1, the sections sit below it, nothing is a dialog", async () => {
    serve({ cards: [card(1), card(2)], entries: [], empty: null });
    show("o2");
    expect(await screen.findByRole("heading", { level: 1, name: "Echte Aloe 2" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(String(fetchFn.mock.calls[0]?.[0])).toContain("/exchange/match");
    expect(await screen.findByText("Gut bewurzelt")).toBeTruthy();
    expect(await screen.findByText("Zuletzt behandelt: Wollläuse, 10.09.2026")).toBeTruthy();
    expect(await screen.findByText("Zurzeit in der Ruhephase.")).toBeTruthy();
    const sections = screen.getAllByRole("heading", { level: 2 });
    expect(sections.length).toBeGreaterThan(0);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("US-TAU-01 · US-QS-32 a card that was answered with Später or Nein and is reconsidered opens too (it stays in the deck as an entry)", async () => {
    serve({
      cards: [card(1)],
      entries: [
        {
          offerId: "o7",
          answer: "later",
          answeredOn: "2026-10-12",
          speciesLatin: "Aloe vera 7",
          speciesGerman: "Echte Aloe 7",
          giverName: "Ben7",
          state: "open",
          card: card(7),
        },
      ],
      empty: null,
    });
    show("o7");
    expect(await screen.findByRole("heading", { level: 1, name: "Echte Aloe 7" })).toBeTruthy();
  });

  it("US-QS-32 the header carries the way back to the match deck, and a pushed page goes one entry back", async () => {
    serve({ cards: [card(1)], entries: [], empty: null });
    show("o1", ["/friends/match", { pathname: "/friends/match/card/o1", state: pushedState() }]);
    await screen.findByRole("heading", { level: 1, name: "Echte Aloe 1" });
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Passende Angebote" }));
    expect(where()).toBe("/friends/match");
  });

  it("US-QS-32 · SG-NAV-05 a page opened by a direct link has no entry below: the chevron replaces the page by the deck, never leaves the app", async () => {
    serve({ cards: [card(1)], entries: [], empty: null });
    show("o1");
    await screen.findByRole("heading", { level: 1, name: "Echte Aloe 1" });
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Passende Angebote" }));
    expect(where()).toBe("/friends/match");
  });

  it("US-QS-32 · SG-NAV-09 · P-10 an offer that is in no deck (answered with Anfragen, ended or unknown) says so, keeps the address and leads back with a replace", async () => {
    serve({ cards: [card(1)], entries: [], empty: null });
    show("o9");
    expect(await screen.findByText("Diesen Eintrag gibt es nicht mehr.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Angebot" })).toBeTruthy();
    expect(where()).toBe("/friends/match/card/o9");
    await userEvent.click(screen.getByRole("link", { name: "Zurück zu Passende Angebote" }));
    expect(where()).toBe("/friends/match");
  });

  it("US-QS-32 · SG-NAV-09 a reconsidered entry whose offer has ended has no card: the page says it is gone", async () => {
    serve({
      cards: [],
      entries: [
        {
          offerId: "o8",
          answer: "no",
          answeredOn: "2026-10-12",
          speciesLatin: "Aloe vera 8",
          speciesGerman: "Echte Aloe 8",
          giverName: "Ben8",
          state: "ended",
          card: null,
        },
      ],
      empty: "all_answered",
    });
    show("o8");
    expect(await screen.findByText("Diesen Eintrag gibt es nicht mehr.")).toBeTruthy();
  });

  it("US-QS-32 · P-10 a failing load shows the error with a retry, and the retry shows the card", async () => {
    fetchFn
      .mockImplementationOnce(async () =>
        response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } }),
      )
      .mockImplementation(async () =>
        response(200, { cards: [card(1)], entries: [], empty: null }),
      );
    show("o1");
    expect((await screen.findByRole("alert")).textContent).toContain("Der Server antwortet nicht.");
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Echte Aloe 1" })).toBeTruthy(),
    );
  });

  it("US-QS-32 · QG-D2 the page shows only what the card of the whitelist holds: no fetch beyond the deck, no field the card does not have", async () => {
    serve({ cards: [card(1)], entries: [], empty: null });
    show("o1");
    await screen.findByRole("heading", { level: 1, name: "Echte Aloe 1" });
    const urls = fetchFn.mock.calls.map((c) => new URL(String(c[0])).pathname);
    expect(urls).toEqual(["/exchange/match"]);
  });
});

describe("US-QS-32 · SG-TYPE-08 the name on the match card page (issue 2175)", () => {
  it("US-QS-32 · SG-TYPE-08 the German name titles the page, and the scientific name stands once in italics below", async () => {
    serve({ cards: [card(1)], entries: [], empty: null });
    show("o1");
    expect(await screen.findByRole("heading", { level: 1, name: "Echte Aloe 1" })).toBeTruthy();
    const scientific = await screen.findByText("Aloe vera 1");
    expect(scientific.classList.contains("italic")).toBe(true);
  });

  it("US-QS-32 · SG-TYPE-08 without a German name the scientific name is the title, in italics, and is not repeated", async () => {
    serve({ cards: [card(1, { speciesGerman: null })], entries: [], empty: null });
    show("o1");
    const heading = await screen.findByRole("heading", { level: 1, name: "Aloe vera 1" });
    expect(heading.querySelector("i")?.textContent).toBe("Aloe vera 1");
    await screen.findByText("Gut bewurzelt");
    expect(screen.getAllByText("Aloe vera 1")).toHaveLength(1);
  });
});
