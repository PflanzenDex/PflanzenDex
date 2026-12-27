// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNDO_MS } from "@/shared/feedback/undo-row/use-undo";
import { errorText } from "@/shared/lib/error-text";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { filledIn, hasOwnBorder, isFilled, isPlain, isTinted } from "@/shared/ui/button.roles";
import { plain } from "@/shared/testing/plain-text";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";

/** The line of an answered offer: split in parts that stay whole (US-QS-15), it reads as one text. */
const answerLine = (text: string) => (_: string, el: Element | null) =>
  !!el?.querySelector(":scope > [data-meta-part]") && plain(el.textContent) === text;
import { MatchPage } from "./match";

/** The meta line of the end card: the counts above zero, "1 angefragt · 2 abgelehnt" (F-0283). */
const endCounts = () => plain(document.querySelector("[data-end-counts]")?.textContent);
/** The name of the region of an answer list with entries: "Später ansehen · 2 Angebote" (F-0280; the dot and the number keep their no-break spaces). */
const listName = (title: string, count: number) => (name: string) =>
  plain(name) === `${title} · ${count} Angebot${count === 1 ? "" : "e"}`;

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const card = (n: number, extra: Record<string, unknown> = {}) => ({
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
  // The catalog picture of the species (US-QS-32): none by default, as the API answers an unknown one.
  imageUrl: null,
  imageSourceUrl: null,
  ...extra,
});

const entry = (n: number, answer: "no" | "later", state = "open") => ({
  offerId: `o${n}`,
  answer,
  answeredOn: "2026-10-12",
  speciesLatin: `Aloe vera ${n}`,
  speciesGerman: `Echte Aloe ${n}`,
  giverName: `Ben${n}`,
  state,
  card: state === "open" ? card(n) : null,
});

/** The reason the server gives for an empty deck (US-TAU-07); reset after each test. */
let emptyReason: string | null = null;
/** The open requests of the keeper the server counts (US-TAU-02); absent when `undefined`, reset after each test. */
let serverRequested: number | undefined;

function server(
  cards: unknown[],
  yes: (id: string) => Promise<Response> = async () =>
    response(201, { outcome: "requested", swapId: "sw1" }),
  entries: unknown[] = [],
  answer: (id: string, method: string) => Promise<Response> = async (_id, method) =>
    method === "DELETE"
      ? response(200, { undone: true })
      : response(200, { answeredOn: "2026-10-18" }),
  undoYes: (id: string) => Promise<Response> = async () => response(200, { undone: true }),
) {
  const posts: string[] = [];
  const answers: string[] = [];
  const bodies: string[] = [];
  /** The paths of "Rückgängig" on a Yes (DELETE …/yes) and the Idempotency-Key each one carried (US-TAU-02, US-QS-03). */
  const undone: string[] = [];
  const undoKeys: (string | null)[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      const id = u.pathname.split("/")[3] ?? "";
      const method = init?.method ?? "";
      if (u.pathname.endsWith("/answer")) {
        const body =
          typeof init?.body === "string" ? (JSON.parse(init.body) as { answer?: string }) : {};
        answers.push(`${method} ${id}${body.answer ? ` ${body.answer}` : ""}`);
        return answer(id, method);
      }
      if (method === "DELETE" && u.pathname.endsWith("/yes")) {
        undone.push(u.pathname);
        undoKeys.push(new Headers(init?.headers).get("Idempotency-Key"));
        return undoYes(id);
      }
      if (method === "POST") {
        posts.push(u.pathname);
        bodies.push(typeof init?.body === "string" ? init.body : "");
        return yes(id);
      }
      return u.pathname === "/exchange/match"
        ? response(200, { cards, entries, empty: emptyReason, requested: serverRequested })
        : response(404, {});
    }),
  );
  return Object.assign(posts, { answers, bodies, undone, undoKeys });
}
const open = (calm = false) =>
  render(
    <MemoryRouter>
      <MatchPage api="http://api" token={token} calm={calm} />
    </MemoryRouter>,
  );
const current = () => screen.findByRole("article");
const press = (name: RegExp | string) => userEvent.click(screen.getByRole("button", { name }));
/** The reserved line of the decision row, the one place of the result of a Yes (US-TAU-02, SG-FEED-03). */
const resultLine = () => document.querySelector<HTMLElement>("[data-result-line]");
const resultText = () => plain(resultLine()?.textContent);
/** `el` lies over the card: its holder is absolute at the top of the relative wrapper that holds the card. */
const isOverCard = (el: Element | null | undefined) => {
  const holder = el?.parentElement;
  return (
    holder?.classList.contains("absolute") === true &&
    holder.classList.contains("top-2") &&
    holder.parentElement?.classList.contains("relative") === true &&
    holder.parentElement.querySelector("article") !== null
  );
};

/** A drag from one x to another on the current card; the threshold is 120 px at the width below (US-TAU-02). */
const swipe = async (from: number, to: number) => {
  const el = await current();
  fireEvent.pointerDown(el, { clientX: from, clientY: 100 });
  fireEvent.pointerMove(el, { clientX: to, clientY: 105 });
  fireEvent.pointerUp(el, { clientX: to, clientY: 105 });
};
const swipeUp = async (from: number, to: number) => {
  const el = await current();
  fireEvent.pointerDown(el, { clientX: 150, clientY: from });
  fireEvent.pointerMove(el, { clientX: 150, clientY: to });
  fireEvent.pointerUp(el, { clientX: 150, clientY: to });
};

/** Cards are 300 px wide in jsdom (no layout): the threshold is 120 px (starting value, assumption). */
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 300,
  });
});

afterEach(() => {
  emptyReason = null;
  serverRequested = undefined;
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

describe("US-TAU-01 match card in the web app", () => {
  it("US-TAU-01 · US-QS-32 shows one card with names, giver, the offer as one fact and the reason; the rest is on the page of Mehr, without any score", async () => {
    server([card(1), card(2)]);
    open();
    const c = within(await current());
    expect(c.getByRole("heading", { name: "Echte Aloe 1" })).toBeTruthy();
    expect(c.getByText("Aloe vera 1")).toBeTruthy();
    expect(c.getByText("Von Ben1")).toBeTruthy();
    expect(c.getByText(answerLine("Steckling · Tauschen"))).toBeTruthy();
    expect(c.getByText("Auf deiner Wunschliste")).toBeTruthy();
    expect(c.queryByText(/Gut bewurzelt|Wollläuse|Ruhephase/)).toBeNull();
    expect(screen.getByText("Karte 1 von 2")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/%|Punkte|Sterne/);
    await userEvent.click(c.getByRole("button", { name: "Mehr: Echte Aloe 1" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Echte Aloe 1" })).toBeTruthy();
    expect(await screen.findByText("Gut bewurzelt")).toBeTruthy();
    expect(screen.getByText("Zuletzt behandelt: Wollläuse, 10.09.2026")).toBeTruthy();
    expect(screen.getByText("Zurzeit in der Ruhephase.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-TAU-04 shows the own reasoning of the wish exactly as written, and nothing when there is none", async () => {
    server([
      card(1, {
        reasons: [{ kind: "wishlist", species: "Aloe vera 1", reasoning: "Bleibt klein!" }],
      }),
      card(2),
    ]);
    open();
    const c = within(await current());
    expect(c.getByText("Auf deiner Wunschliste")).toBeTruthy();
    await userEvent.click(c.getByRole("button", { name: "Mehr: Echte Aloe 1" }));
    expect(await screen.findByText("Dein Grund: Bleibt klein!")).toBeTruthy();
    await press("Zurück zu Passende Angebote");
    await press(/^Ablehnen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    expect(screen.queryByText(/Dein Grund/)).toBeNull();
  });

  it("US-TAU-01 offers Ablehnen, Später and Anfragen as buttons that name species and giver (NFR-13)", async () => {
    server([card(1)]);
    open();
    await current();
    expect(screen.getByRole("button", { name: "Anfragen: Echte Aloe 1 von Ben1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ablehnen: Echte Aloe 1 von Ben1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Später: Echte Aloe 1 von Ben1" })).toBeTruthy();
  });

  it("US-TAU-01 an empty deck names the reason and the next steps (P-09)", async () => {
    server([]);
    open();
    expect(await screen.findByText(/passt kein Angebot zu deiner Wunschliste/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Tauschbörse öffnen" }).getAttribute("href")).toBe(
      "/friends/exchange",
    );
    expect(screen.getByRole("link", { name: "Wunsch hinzufügen" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Freunde einladen" })).toBeTruthy();
  });
});

describe("US-TAU-03 Yes asks for the offer", () => {
  it("US-TAU-03 Ja sends one request for this offer at once, without a question, and shows the next card", async () => {
    const posts = server([card(1), card(2)]);
    open();
    await current();
    await press(/^Anfragen:/);
    expect(await screen.findByRole("heading", { name: "Echte Aloe 2" })).toBeTruthy();
    expect([...posts]).toEqual(["/exchange/match/o1/yes"]);
    expect(posts.bodies.map((b) => JSON.parse(b))).toEqual([{}]);
    // The result is the line "Angefragt · Rückgängig", not a status text above the card (US-TAU-02, SG-FEED-02).
    expect(screen.queryByRole("status")).toBeNull();
    expect(resultLine()?.textContent).toContain("Angefragt");
  });

  it("US-TAU-03 an offer that is already requested says so and moves on", async () => {
    server([card(1), card(2)], async () =>
      response(201, { outcome: "already_requested", swapId: null }),
    );
    open();
    await current();
    await press(/^Anfragen:/);
    expect(await screen.findByText("Schon angefragt: Echte Aloe 1.")).toBeTruthy();
  });

  it("US-TAU-03 an answer on an offer I already requested is refused as such: the card moves on with that reason and nothing is stored", async () => {
    const posts = server([card(1), card(2)], undefined, [], async () =>
      response(409, { error: { code: "swap.already_requested", text: "x" } }),
    );
    open();
    await current();
    await press(/^Ablehnen:/);
    expect(await screen.findByText("Schon angefragt: Echte Aloe 1.")).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Echte Aloe 2" })).toBeTruthy();
    expect(posts.answers).toEqual(["PUT o1 no"]);
    expect(screen.getByText("Mit „Ablehnen“ legst du eine Karte hier ab.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: /^Abgelehnt/ })).toBeNull();
  });

  it("US-TAU-06 P-10 a Later entry whose offer I requested stays listed, with a link to Requests and no silent drop", async () => {
    server([card(2)], undefined, [entry(1, "later", "requested")]);
    open();
    await current();
    const section = within(screen.getByRole("region", { name: listName("Später ansehen", 1) }));
    expect(section.getByText("Schon angefragt, du findest sie unter Anfragen.")).toBeTruthy();
    expect(section.getByRole("link", { name: /^Anfrage ansehen/ }).getAttribute("href")).toBe(
      "/friends/exchange?part=requests",
    );
  });

  it("US-TAU-03 an offer that is gone says the one general text, never which reason applies (P-05, P-10), and the deck goes on", async () => {
    server([card(1), card(2)], async () =>
      response(404, { error: { code: "offer.not_found", text: "x" } }),
    );
    open();
    await current();
    await press(/^Anfragen:/);
    expect(await screen.findByRole("heading", { name: "Echte Aloe 2" })).toBeTruthy();
    const notice = screen.getByRole("status").textContent ?? "";
    expect(notice).toContain("Echte Aloe 1");
    expect(notice).toContain(
      "Nicht mehr verfügbar: Das Angebot wurde zurückgezogen oder vergeben, oder die Freundschaft endete.",
    );
    expect(notice).not.toContain("Angefragt");
    expect(notice).not.toContain("übergeben");
  });

  it("US-TAU-03 any other refusal stays visible and the card stays", async () => {
    server([card(1), card(2)], async () =>
      response(500, { error: { code: "server.unknown", text: "x" } }),
    );
    open();
    await current();
    await press(/^Anfragen:/);
    expect(await screen.findByText(/Fehler aufgetreten/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Echte Aloe 1", hidden: true })).toBeTruthy();
    await press("Weiter");
    expect(await screen.findByRole("heading", { name: "Echte Aloe 1" })).toBeTruthy();
    expect(screen.queryByText(/Fehler aufgetreten/)).toBeNull();
  });
});

describe("US-TAU-02 answering with buttons and swipe, stored privately", () => {
  /** The moving layer of the card (its own transform, the parent of the article). */
  const movingLayer = async () => (await current()).parentElement as HTMLElement;

  it("US-TAU-02 Ablehnen and Später are stored for this account, send no request, and the end view counts them with a next step", async () => {
    const posts = server([card(1), card(2)]);
    open();
    await current();
    await press(/^Ablehnen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    expect(screen.getByRole("status").textContent).toBe(
      "Abgelehnt: Echte Aloe 1. Der Freund erfährt davon nichts.",
    );
    await press(/^Später/);
    expect(await screen.findByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    expect(endCounts()).toBe("1 für später · 1 abgelehnt");
    expect([...posts]).toEqual([]);
    expect(posts.answers).toEqual(["PUT o1 no", "PUT o2 later"]);
    await press("Diese Karten jetzt ansehen");
    expect(await screen.findByRole("heading", { name: "Echte Aloe 2" })).toBeTruthy();
  });

  it("US-TAU-02 a failed write keeps the card and shows the error; nothing moves on silently (P-10)", async () => {
    server([card(1), card(2)], undefined, [], async () =>
      response(500, { error: { code: "server.unknown", text: "x" } }),
    );
    open();
    await current();
    await press(/^Ablehnen:/);
    expect(await screen.findByText(/Fehler aufgetreten/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Echte Aloe 1", hidden: true })).toBeTruthy();
  });

  it("US-TAU-02 Rückgängig takes back the stored Ablehnen", async () => {
    const posts = server([card(1), card(2)]);
    open();
    await current();
    await press(/^Ablehnen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    await press("Rückgängig");
    expect(await screen.findByRole("heading", { name: "Echte Aloe 1" })).toBeTruthy();
    expect(posts.answers).toEqual(["PUT o1 no", "DELETE o1"]);
  });

  it("US-TAU-02 P-10 cards answered with Später earlier are findable in their own section and can be shown again", async () => {
    server([card(2)], undefined, [entry(1, "later")]);
    open();
    await current();
    const section = within(screen.getByRole("region", { name: listName("Später ansehen", 1) }));
    expect(
      section.getByText(answerLine("Echte Aloe 1 (Aloe vera 1) von Ben1 · 12.10.2026")),
    ).toBeTruthy();
    await userEvent.click(section.getByRole("button", { name: "Diese Karten jetzt ansehen" }));
    expect(await screen.findByRole("heading", { name: "Echte Aloe 1" })).toBeTruthy();
  });

  it("US-TAU-02 with only Später cards left the deck says so instead of looking empty", async () => {
    server([], undefined, [entry(1, "later")]);
    open();
    expect(await screen.findByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    expect(endCounts()).toBe("1 für später");
    // One action under one name (issue 2769 item 7, SG-COPY-03): the end card carries it, the list below leaves its copy out, and
    // no button reads like the heading of the list.
    expect(screen.getAllByRole("button", { name: "Diese Karten jetzt ansehen" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Später ansehen" })).toBeNull();
    expect(screen.getByRole("region", { name: listName("Später ansehen", 1) })).toBeTruthy();
  });

  it("US-QS-32 issue 2769 item 2 with only declined answers the end card has no button that changes nothing: the list is below it and offers 'Wieder ansehen'", async () => {
    server([], undefined, [entry(1, "no"), entry(2, "no")]);
    open();
    expect(await screen.findByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    expect(endCounts()).toBe("2 abgelehnt");
    expect(screen.queryByRole("button", { name: "Abgelehnte ansehen" })).toBeNull();
    const declined = within(screen.getByRole("region", { name: listName("Abgelehnt", 2) }));
    expect(declined.getAllByRole("button", { name: /^Wieder ansehen/ })).toHaveLength(2);
    await userEvent.click(
      declined.getAllByRole("button", { name: /^Wieder ansehen/ })[0] as HTMLElement,
    );
    expect(await screen.findByRole("heading", { name: "Echte Aloe 1" })).toBeTruthy();
  });

  it("US-TAU-06 the lists show Später and Abgelehnt with dates; Wieder ansehen puts a declined card back into the deck", async () => {
    const posts = server([card(2)], undefined, [entry(1, "no"), entry(3, "later")]);
    open();
    await current();
    const declined = within(screen.getByRole("region", { name: listName("Abgelehnt", 1) }));
    expect(
      declined.getByText(answerLine("Echte Aloe 1 (Aloe vera 1) von Ben1 · 12.10.2026")),
    ).toBeTruthy();
    expect(
      within(screen.getByRole("region", { name: listName("Später ansehen", 1) })).getByText(
        answerLine("Echte Aloe 3 (Aloe vera 3) von Ben3 · 12.10.2026"),
      ),
    ).toBeTruthy();
    await userEvent.click(declined.getByRole("button", { name: /^Wieder ansehen/ }));
    expect(await screen.findByText("Mit „Ablehnen“ legst du eine Karte hier ab.")).toBeTruthy();
    expect(posts.answers).toEqual(["DELETE o1"]);
    await press(/^Ablehnen:/);
    expect(await screen.findByRole("heading", { name: "Echte Aloe 1" })).toBeTruthy();
  });

  it("US-TAU-06 P-10 an entry whose offer ended says why and is removed only by the keeper", async () => {
    const posts = server([card(2)], undefined, [
      entry(1, "later", "unavailable"),
      entry(4, "no", "wish_done"),
    ]);
    open();
    await current();
    expect(screen.getByText(/Nicht mehr verfügbar/)).toBeTruthy();
    expect(screen.getByText(/Wunsch erledigt/)).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: "Aus der Liste entfernen: Echte Aloe 1 von Ben1" }),
    );
    expect(await screen.findByText("Mit „Später“ legst du eine Karte hier ab.")).toBeTruthy();
    expect(posts.answers).toEqual(["DELETE o1"]);
    expect(screen.getByText(/Wunsch erledigt/)).toBeTruthy();
  });

  it("US-TAU-06 F-0280 an empty list is one quiet line without a frame; the long explanation of Später and Ablehnen is in the help of the deck, not in the list", async () => {
    server([card(2)]);
    open();
    await current();
    expect(screen.getByText("Mit „Später“ legst du eine Karte hier ab.")).toBeTruthy();
    expect(screen.getByText("Mit „Ablehnen“ legst du eine Karte hier ab.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: /^Später ansehen|^Abgelehnt/ })).toBeNull();
    expect(document.body.textContent).not.toMatch(/nächsten Tag|noch einmal überlegen/);
  });

  it("US-TAU-02 a swipe to the left is Ablehnen", async () => {
    const posts = server([card(1), card(2)]);
    open();
    await swipe(250, 100);
    expect(await screen.findByRole("heading", { name: "Echte Aloe 2" })).toBeTruthy();
    expect(posts.answers).toEqual(["PUT o1 no"]);
  });

  it("FR-TAU-03 US-TAU-02 a swipe to the right sends the request at once: no question follows, the card does not return", async () => {
    const posts = server([card(1), card(2)]);
    open();
    await swipe(50, 250);
    expect(await screen.findByRole("heading", { name: "Echte Aloe 2" })).toBeTruthy();
    expect([...posts]).toEqual(["/exchange/match/o1/yes"]);
    expect(posts.bodies.map((b) => JSON.parse(b))).toEqual([{}]);
    expect(document.body.textContent).not.toMatch(/anfragen: Echte Aloe|Abbrechen/);
    expect(screen.queryByRole("button", { name: "Abbrechen" })).toBeNull();
    expect(resultText()).toBe("Angefragt · Rückgängig");
  });

  it("US-TAU-02 a swipe shorter than 40 percent of the card width decides nothing", async () => {
    const posts = server([card(1), card(2)]);
    open();
    await swipe(100, 190);
    expect(screen.getByRole("heading", { name: "Echte Aloe 1" })).toBeTruthy();
    expect(posts.answers).toEqual([]);
  });

  it("US-TAU-02 a swipe up is Später: stored privately, the card leaves and nothing is sent", async () => {
    const posts = server([card(1), card(2)]);
    open();
    await swipeUp(300, 120);
    expect(await screen.findByRole("heading", { name: "Echte Aloe 2" })).toBeTruthy();
    expect(posts.answers).toEqual(["PUT o1 later"]);
    expect([...posts]).toEqual([]);
  });

  it("US-TAU-02 Rückgängig brings the card back to its place", async () => {
    server([card(1), card(2)]);
    open();
    await current();
    await press(/^Ablehnen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    await press("Rückgängig");
    expect(await screen.findByRole("heading", { name: "Echte Aloe 1" })).toBeTruthy();
    expect((await movingLayer()).style.getPropertyValue("--swipe-x")).toBe("0px");
  });

  it("NFR-13 with reduced motion a swipe to the left still answers, after the stamp and without a fly-off", async () => {
    const before = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      const posts = server([card(1), card(2)]);
      open();
      await swipe(250, 100);
      expect(await screen.findByRole("heading", { name: "Echte Aloe 2" })).toBeTruthy();
      expect(posts.answers).toEqual(["PUT o1 no"]);
    } finally {
      window.matchMedia = before;
    }
  });
});

const BOTH = {
  kind: "both_ways",
  giverName: "Ben1",
  offerId: "mine1",
  specimenId: "spec-mine",
  speciesLatin: "Echeveria elegans",
  speciesGerman: "Echeverie",
};
const bothCard = (n: number) =>
  card(n, { reasons: [{ kind: "wishlist", species: `Aloe vera ${n}`, reasoning: null }, BOTH] });

describe("US-TAU-06 · SC 2.4.3 removing the last entry of a list keeps the focus in the deck (issue 3241)", () => {
  it("US-TAU-06 removing the last entry of Später ansehen moves the focus to the next control, the Abgelehnt entry", async () => {
    const posts = server([], undefined, [
      entry(1, "later", "unavailable"),
      entry(2, "no", "unavailable"),
    ]);
    open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Aus der Liste entfernen: Echte Aloe 1 von Ben1" }),
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Aus der Liste entfernen: Echte Aloe 2 von Ben2" }),
      ),
    );
    expect(posts.answers).toEqual(["DELETE o1"]);
  });

  it("US-TAU-06 removing the last entry of Abgelehnt moves the focus to the next control, the Später ansehen entry", async () => {
    const posts = server([], undefined, [
      entry(1, "later", "unavailable"),
      entry(2, "no", "unavailable"),
    ]);
    open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Aus der Liste entfernen: Echte Aloe 2 von Ben2" }),
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Aus der Liste entfernen: Echte Aloe 1 von Ben1" }),
      ),
    );
    expect(posts.answers).toEqual(["DELETE o2"]);
  });

  it("US-TAU-06 removing the very last entry, of Später ansehen, moves the focus to the end card's action, never to the body", async () => {
    const posts = server([], undefined, [entry(1, "later", "unavailable")]);
    open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Aus der Liste entfernen: Echte Aloe 1 von Ben1" }),
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("link", { name: "Anfragen ansehen" })),
    );
    expect(document.activeElement).not.toBe(document.body);
    expect(posts.answers).toEqual(["DELETE o1"]);
  });

  it("US-TAU-06 removing the very last entry, of Abgelehnt, moves the focus to the end card's action, never to the body", async () => {
    const posts = server([], undefined, [entry(2, "no", "unavailable")]);
    open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Aus der Liste entfernen: Echte Aloe 2 von Ben2" }),
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("link", { name: "Anfragen ansehen" })),
    );
    expect(document.activeElement).not.toBe(document.body);
    expect(posts.answers).toEqual(["DELETE o2"]);
  });
});

describe("US-TAU-05 fits both ways in the web app", () => {
  it("US-TAU-05 the chip and the sentence name my offer; a card without it says nothing about the giver's wishes", async () => {
    server([bothCard(1), card(2)]);
    open();
    const c = within(await current());
    expect(c.getByText("Passt in beide Richtungen")).toBeTruthy();
    await userEvent.click(c.getByRole("button", { name: "Mehr: Echte Aloe 1" }));
    expect(await screen.findByText("Ben1 möchte Echeverie von dir.")).toBeTruthy();
    await press("Zurück zu Passende Angebote");
    await press(/^Ablehnen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    expect(screen.queryByText("Passt in beide Richtungen")).toBeNull();
    expect(document.body.textContent).not.toMatch(/%|Punkte|Sterne/);
  });

  it("US-TAU-07 US-TAU-05 calm mode keeps the chip: it is information, not a reward", async () => {
    server([bothCard(1)]);
    open(true);
    expect(within(await current()).getByText("Passt in beide Richtungen")).toBeTruthy();
  });

  it("US-TAU-05 FR-TAU-03 Anfragen on such a card sends at once and proposes my matching offer as the counter-offer; no extra confirmation", async () => {
    const posts = server([bothCard(1), card(2)]);
    open();
    await current();
    await press(/^Anfragen:/);
    expect(await screen.findByRole("heading", { name: "Echte Aloe 2" })).toBeTruthy();
    expect([...posts]).toEqual(["/exchange/match/o1/yes"]);
    expect(posts.bodies.map((b) => JSON.parse(b))).toEqual([{ counterSpecimenId: "spec-mine" }]);
    expect(screen.queryByText(/Gegengabe|Mit Echeverie anfragen|Ohne Gegengabe/)).toBeNull();
    expect(resultText()).toBe("Angefragt · Rückgängig");
  });

  it("US-TAU-05 FR-TAU-03 a swipe to the right on such a card sends at once with the counter-offer", async () => {
    const posts = server([bothCard(1), card(2)]);
    open();
    await swipe(50, 250);
    expect(await screen.findByRole("heading", { name: "Echte Aloe 2" })).toBeTruthy();
    expect(posts.bodies.map((b) => JSON.parse(b))).toEqual([{ counterSpecimenId: "spec-mine" }]);
    expect(screen.queryByText(/Gegengabe/)).toBeNull();
  });

  it("US-TAU-05 Rückgängig on such a card takes the whole request back, and the card is the same one again", async () => {
    const posts = server([bothCard(1), card(2)]);
    open();
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    await press("Rückgängig");
    expect(await screen.findByRole("heading", { name: "Echte Aloe 1" })).toBeTruthy();
    expect(posts.undone).toEqual(["/exchange/match/o1/yes"]);
    expect(screen.getByText("Passt in beide Richtungen")).toBeTruthy();
  });
});

describe("US-TAU-07 empty states and calm mode", () => {
  it.each([
    ["no_friends", /Noch keine Freunde/, "Freund hinzufügen", "/friends?sheet=add"],
    ["no_wishes", /Wunschliste ist leer/, "Wunsch hinzufügen", "/collection?view=wishlist"],
    ["no_offers", /bieten gerade nichts an/, "Tauschbörse öffnen", "/friends/exchange"],
    ["no_match", /passt kein Angebot/, "Tauschbörse öffnen", "/friends/exchange"],
    // US-TAU-03: every matching offer has my open request; the link opens the requests part, not the offers.
    ["all_requested", /hast du angefragt/, "Anfragen ansehen", "/friends/exchange?part=requests"],
    // US-TAU-07: no card is left because my No or Later holds the rest; the link opens the deck with its lists.
    ["all_answered", /Für jetzt durch/, "Später ansehen", "/friends/match"],
  ])(
    "US-TAU-07 P-09 an empty deck (%s) names the reason and the next step",
    async (reason, text, label, href) => {
      emptyReason = reason;
      server([]);
      open();
      expect(await screen.findByText(text)).toBeTruthy();
      expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(href);
    },
  );

  it("US-TAU-07 F-0281 the deck of a keeper without friends says 'Noch keine Freunde' and, in one line, where offers come from; the link opens the step it names, 'Freund hinzufügen' (issue 2769 item 1, SG-COPY-03)", async () => {
    emptyReason = "no_friends";
    server([]);
    open();
    expect(await screen.findByRole("heading", { name: "Noch keine Freunde" })).toBeTruthy();
    expect(screen.getByText("Passende Angebote kommen von Freunden.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Freund hinzufügen" }).getAttribute("href")).toBe(
      "/friends?sheet=add",
    );
    expect(screen.queryByRole("link", { name: "Freund einladen" })).toBeNull();
    // The long explanation and the first person of the old title are gone.
    expect(document.body.textContent).not.toMatch(
      /Du hast noch keine Freunde|Lade zuerst einen Freund ein/,
    );
  });

  it("US-TAU-07 US-ACH-08 calm mode shows no counters at the end of the deck, normal mode does", async () => {
    server([card(1)]);
    open(true);
    await current();
    await press(/^Ablehnen:/);
    expect(await screen.findByText("Für jetzt durch")).toBeTruthy();
    expect(document.querySelector("[data-end-counts]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d angefragt|\d für später/);
    cleanup();
    server([card(1)]);
    open(false);
    await current();
    await press(/^Ablehnen:/);
    expect(await screen.findByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    expect(endCounts()).toBe("1 abgelehnt");
  });
});

describe("US-QS-14 · US-QS-15 the matching offers are a sub-page with one page header", () => {
  it("US-QS-14 have exactly one h1 while they load, and the page header's back control leads to the exchange", () => {
    server([card(1)]);
    open();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Passende Angebote",
    ]);
    expect(screen.getByRole("link", { name: "Zurück zur Tauschbörse" }).getAttribute("href")).toBe(
      "/friends/exchange",
    );
  });

  it("US-QS-15 the frame is one screen, so at a large text size only the content region scrolls (DS-61)", () => {
    server([card(1)]);
    open();
    expect(document.querySelector("[data-scroll-region]")).toBeNull();
  });
});

describe("US-TAU-02 the summary counts the open requests the server holds", () => {
  it("US-TAU-02 P-10 after a reload the summary counts the open requests from the server", async () => {
    serverRequested = 4;
    server([], undefined, [entry(1, "later")]);
    open();
    expect(await screen.findByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    expect(endCounts()).toBe("4 angefragt · 1 für später");
  });

  it("US-TAU-02 a Yes in this session adds one to the count the server gave", async () => {
    serverRequested = 4;
    server([card(1), card(2)]);
    open();
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    await press(/^Ablehnen:/);
    expect(await screen.findByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    expect(endCounts()).toBe("5 angefragt · 1 abgelehnt");
  });

  it("US-TAU-02 a Yes that finds the offer already requested still counts, as a reload would", async () => {
    // The request was made elsewhere: the card had no open request of mine at load, so the server count lacks it.
    serverRequested = 4;
    server([card(1), card(2)], async () =>
      response(201, { outcome: "already_requested", swapId: null }),
    );
    open();
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    await press(/^Ablehnen:/);
    expect(await screen.findByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    expect(endCounts()).toBe("5 angefragt · 1 abgelehnt");
  });

  it("US-TAU-02 without a count from the server the summary starts at 0 and counts this session only", async () => {
    server([card(1)]);
    open();
    await current();
    await press(/^Anfragen:/);
    expect(await screen.findByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    expect(endCounts()).toBe("1 angefragt");
  });

  it("US-TAU-07 US-ACH-08 calm mode shows no count from the server either", async () => {
    serverRequested = 4;
    server([card(1)]);
    open(true);
    await current();
    await press(/^Ablehnen:/);
    expect(await screen.findByText("Für jetzt durch")).toBeTruthy();
    expect(document.querySelector("[data-end-counts]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d angefragt|\d für später/);
  });
});

describe("US-QS-32 · US-QS-15 the match deck: no intro under the title, the help of requests is a page behind an info link (F-0279, issue 2769 item 8)", () => {
  /** The info link in the row of the counter "Karte n von m": a link, because it opens a page (SG-NAV-04). */
  const helpLink = () => screen.getByRole("link", { name: "Hilfe zu Anfragen" });

  it("US-QS-32 F-0279 no intro under the title", async () => {
    server([card(1)]);
    open();
    await current();
    expect(screen.queryByText(/Angebote deiner Freunde, deren Art/)).toBeNull();
  });

  it("US-QS-15 no help block under the card: the line and 'Mehr erfahren' appear only on the help page", async () => {
    server([card(1)]);
    open();
    await current();
    expect(screen.queryByText(/erfährt nur von einer Anfrage/)).toBeNull();
    expect(screen.queryByText("Mehr erfahren")).toBeNull();
    expect(document.querySelector("details")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-15 the info link stands in the row of the counter, which keeps its live text", async () => {
    server([card(1), card(2)]);
    open();
    await current();
    const counter = screen.getByText("Karte 1 von 2");
    expect(counter.getAttribute("aria-live")).toBe("polite");
    expect(counter.parentElement?.contains(helpLink())).toBe(true);
    // The live region holds the counter only: the link is not announced with every card.
    expect(counter.contains(helpLink())).toBe(false);
  });

  it("US-QS-15 · SG-TOUCH-01 · SG-ICON-02 the info link is an icon with a German name, a target of 44 px, and its icon is hidden", async () => {
    server([card(1)]);
    open();
    await current();
    const link = helpLink();
    expect(link.className).toContain("min-h-[44px]");
    expect(link.className).toContain("min-w-[44px]");
    expect(link.textContent).toBe("");
    expect(link.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("US-QS-32 issue 2769 item 8 SG-SHEET-01 the info link opens the read topic as a page of its own, not as a sheet", async () => {
    server([card(1)]);
    const where = vi.fn();
    const Where = () => {
      where(useLocation().pathname);
      return null;
    };
    render(
      <MemoryRouter initialEntries={["/friends/match"]}>
        <MatchPage api="http://api" token={token} />
        <Where />
      </MemoryRouter>,
    );
    await current();
    expect(helpLink().getAttribute("href")).toBe("/friends/match/help");
    await userEvent.click(helpLink());
    expect(where).toHaveBeenLastCalledWith("/friends/match/help");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-15 the keyboard follows the link: Enter on the info link", async () => {
    server([card(1)]);
    const where = vi.fn();
    const Where = () => {
      where(useLocation().pathname);
      return null;
    };
    render(
      <MemoryRouter initialEntries={["/friends/match"]}>
        <MatchPage api="http://api" token={token} />
        <Where />
      </MemoryRouter>,
    );
    await current();
    helpLink().focus();
    await userEvent.keyboard("{Enter}");
    expect(where).toHaveBeenLastCalledWith("/friends/match/help");
  });

  it("US-QS-15 at 200 % text the link stays in the row of the counter", async () => {
    server([card(1)]);
    const size = vi
      .spyOn(window, "getComputedStyle")
      .mockReturnValue({ fontSize: "32px" } as CSSStyleDeclaration);
    open();
    await current();
    size.mockRestore();
    expect(screen.getByText("Karte 1 von 1").parentElement?.contains(helpLink())).toBe(true);
  });
});

describe("US-QS-32 · SG-TYPE-04 at 200 % text the match deck scrolls as a whole", () => {
  /** Opens the deck at a 200 % root text size (32 px), as the keeper's setting gives it (US-QS-21, WCAG 1.4.4). The deck reads the size when it mounts and follows a later change (issue 2617). */
  async function openAt200(cards: unknown[] = [card(1)]) {
    server(cards);
    const size = vi
      .spyOn(window, "getComputedStyle")
      .mockReturnValue({ fontSize: "32px" } as CSSStyleDeclaration);
    open();
    const article = await current();
    size.mockRestore();
    return article;
  }
  /** The root of the deck: its first child is the row of the counter "Karte n von m" and the info button. */
  const deckRoot = () =>
    screen.getByText(/^Karte \d+ von \d+$/).parentElement?.parentElement as HTMLElement;

  it("US-QS-15 · US-QS-32 issue 2617 the deck lays out again when the text size is raised after mount", async () => {
    server([card(1)]);
    open();
    await current();
    const sticky = () =>
      screen.getByRole("button", { name: /^Ablehnen:/ }).closest("[data-decision-row]");
    expect(sticky()?.className).toContain("sticky");
    const size = vi
      .spyOn(window, "getComputedStyle")
      .mockReturnValue({ fontSize: "32px" } as CSSStyleDeclaration);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    size.mockRestore();
    expect(sticky()?.className).toContain("sticky");
  });

  it("US-QS-32 · SG-TYPE-04 the decision row is pinned above the tab bar at large text too (owner decision 2026-12-04)", async () => {
    await openAt200();
    const row = screen.getByRole("button", { name: /^Ablehnen:/ }).closest("[data-decision-row]");
    expect(row).not.toBeNull();
    expect(row?.className).toContain("tall-window:sticky");
  });

  it("US-QS-32 · SG-TYPE-04 the decision buttons come after the card in the flow, not over it", async () => {
    const article = await openAt200();
    for (const name of [/^Ablehnen:/, /^Später:/, /^Anfragen:/]) {
      const button = screen.getByRole("button", { name });
      expect(article.contains(button)).toBe(false);
      expect(
        article.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it("US-QS-32 · SG-TYPE-04 no element between the card and the deck holds a scroll region of its own", async () => {
    const article = await openAt200();
    expect(article.className).not.toMatch(/overflow-(y-)?(auto|scroll)/);
    const stop = deckRoot().parentElement;
    for (let el = article.parentElement; el && el !== stop; el = el.parentElement)
      expect(el.className).not.toMatch(/overflow-(y-)?(auto|scroll)/);
  });

  it("US-QS-32 · SG-PHOTO-01 at large text the picture of the card is not capped by the screen height", async () => {
    const article = await openAt200([
      card(1, { imageUrl: "https://upload.wikimedia.org/aloe.jpg" }),
    ]);
    const box = article.querySelector("figure[data-card-picture]")
      ?.firstElementChild as HTMLElement;
    expect(box.className).toContain("aspect-[4/3]");
    expect(box.className).not.toContain("dvh");
  });

  it("US-QS-14 at the normal text size the decision row stays sticky in a tall window, as before", async () => {
    server([card(1)]);
    open();
    await current();
    const row = screen.getByRole("button", { name: /^Ablehnen:/ }).closest("[data-decision-row]");
    expect(row?.className).toContain("tall-window:sticky");
  });
});

describe("US-QS-32 · SG-BTN-01 the match deck has three button styles and no outline", () => {
  it("US-QS-32 · SG-BTN-02 the decision row has one filled 'Anfragen', a tinted 'Später' and a plain 'Ablehnen', and 'Rückgängig' is plain", async () => {
    server([card(1), card(2)]);
    open();
    await current();
    const no = screen.getByRole("button", { name: /^Ablehnen:/ });
    const later = screen.getByRole("button", { name: /^Später:/ });
    const yes = screen.getByRole("button", { name: /^Anfragen:/ });
    expect(isPlain(no)).toBe(true);
    expect(isTinted(later)).toBe(true);
    expect(isFilled(yes)).toBe(true);
    expect([no, later, yes].some(hasOwnBorder)).toBe(false);
    expect(filledIn(document.body)).toEqual([yes]);
    await press(/^Ablehnen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    const undo = screen.getByRole("button", { name: "Rückgängig" });
    expect(isPlain(undo)).toBe(true);
    expect(hasOwnBorder(undo)).toBe(false);
  });

  it("US-QS-32 · SG-BTN-02 in the lists of answers a row's buttons are plain, the one of a list is tinted, none is filled", async () => {
    server([card(2)], undefined, [
      entry(1, "no"),
      entry(3, "later"),
      entry(5, "no", "requested"),
      entry(7, "later", "unavailable"),
    ]);
    open();
    await current();
    const lists = [
      within(screen.getByRole("region", { name: /^Später ansehen/ })),
      within(screen.getByRole("region", { name: /^Abgelehnt/ })),
    ];
    const rowButtons = lists.flatMap((list) => [
      ...list.queryAllByRole("link", { name: /^Anfrage ansehen: / }),
      ...list.queryAllByRole("button", { name: /^(Wieder ansehen|Aus der Liste entfernen)/ }),
    ]);
    expect(rowButtons).toHaveLength(4);
    for (const b of rowButtons) {
      expect(isPlain(b), b.textContent ?? "").toBe(true);
      expect(hasOwnBorder(b)).toBe(false);
    }
    const showLater = lists[0]?.getByRole("button", { name: "Diese Karten jetzt ansehen" });
    expect(showLater && isTinted(showLater)).toBe(true);
    expect(filledIn(screen.getByRole("region", { name: /^Abgelehnt/ }))).toEqual([]);
    expect(filledIn(screen.getByRole("region", { name: /^Später ansehen/ }))).toEqual([]);
  });
});

describe("US-TAU-02 · US-TAU-03 · US-TAU-05 the result line of a Yes: 'Angefragt · Rückgängig' for 8 s (issue 2768, SG-FEED-03)", () => {
  const undoButton = () => screen.queryByRole("button", { name: "Rückgängig" });
  /** The test clock runs on, so the waits of the test library still end; `advance` jumps the window. */
  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** Answers the first card with Anfragen and waits for the next one. */
  const askFirst = async () => {
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
  };

  it("US-TAU-02 SG-FEED-05 the line reserves no room: it lies over the top of the card, empty until the Yes, and the Yes moves nothing", async () => {
    server([card(1), card(2)]);
    open();
    const article = await current();
    const line = resultLine() as HTMLElement;
    expect(line).not.toBeNull();
    expect(line.textContent).toBe("");
    expect(line.className).not.toContain("min-h");
    expect(isOverCard(line)).toBe(true);
    const yes = screen.getByRole("button", { name: /^Anfragen:/ });
    const row = yes.closest("[data-decision-row]") as HTMLElement;
    // Over the card, not in the pinned row: neither the stack nor the row covers it (NFR-13).
    expect(row.contains(line)).toBe(false);
    expect(row.className).toContain("tall-window:sticky");
    expect(article.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(line.compareDocumentPosition(yes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    // The same element holds the result: it was there, empty, and now takes a card surface.
    expect(resultLine()).toBe(line);
    expect(line.className).not.toContain("min-h");
    expect(line.className).toContain("bg-card");
  });

  it.each([
    [/^Ablehnen:/, "Abgelehnt: Echte Aloe 1. Der Freund erfährt davon nichts."],
    [/^Später:/, "Später: Echte Aloe 1. Du findest die Karte unter „Später ansehen“."],
  ])(
    "US-TAU-02 SG-FEED-05 after %s the message and its Rückgängig lie together over the next card and take no room of the deck (issue 3072)",
    async (answer, message) => {
      server([card(1), card(2)]);
      open();
      await current();
      await press(answer);
      const article = await screen.findByRole("article");
      await screen.findByRole("heading", { name: "Echte Aloe 2" });
      const undo = screen.getByRole("button", { name: "Rückgängig" });
      const status = screen.getByRole("status");
      // The live region holds the message alone; the button is not announced with it (SG-FEED-04).
      expect(status.textContent).toBe(message);
      expect(status.parentElement).toBe(undo.parentElement);
      expect(isOverCard(undo.parentElement)).toBe(true);
      expect(undo.parentElement?.className).toContain("bg-card");
      expect(undo.closest("[data-decision-row]")).toBeNull();
      expect(undo.className).toContain("min-h-[44px]");
      // Tab reaches Rückgängig after the card and before the decision buttons.
      const yes = screen.getByRole("button", { name: /^Anfragen:/ });
      expect(article.compareDocumentPosition(undo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(undo.compareDocumentPosition(yes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    },
  );

  it("US-TAU-02 SG-FEED-05 the Yes of the last card stands in the flow under the end card and keeps its room, so the lists do not move when the window ends", async () => {
    server([card(1)]);
    open();
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Für jetzt durch" });
    expect(isOverCard(resultLine())).toBe(false);
    expect(resultLine()?.className).toContain("min-h-11");
    expect(resultLine()?.className).not.toContain("bg-card");
  });

  it("US-TAU-02 after Anfragen the line says 'Angefragt · Rückgängig' and the Yes sends exactly once", async () => {
    const posts = server([card(1), card(2)]);
    open();
    await askFirst();
    expect(resultText()).toBe("Angefragt · Rückgängig");
    expect(undoButton()).not.toBeNull();
    expect([...posts]).toEqual(["/exchange/match/o1/yes"]);
  });

  it("US-TAU-02 US-QS-10 SG-FEED-04 the result is told once to the shared live region, with the next step; the line itself is no live region", async () => {
    server([card(1), card(2)]);
    const { container } = render(
      <MemoryRouter>
        <AnnouncerProvider>
          <MatchPage api="http://api" token={token} />
        </AnnouncerProvider>
      </MemoryRouter>,
    );
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    const region = () => container.querySelector("[aria-live='polite'].sr-only")?.textContent;
    await waitFor(() =>
      expect(region()).toBe(
        "Angefragt: Echte Aloe 1 von Ben1. Unter Anfragen kannst du sie verfolgen.",
      ),
    );
    expect(resultLine()?.matches("[aria-live], [role]")).toBe(false);
    expect(resultLine()?.querySelector("[aria-live], [role]")).toBeNull();
  });

  it("US-TAU-02 SG-TOUCH-01 the Rückgängig of the line is a plain button of at least 44 px without a border, and the line holds only it", async () => {
    server([card(1), card(2)]);
    open();
    await askFirst();
    const undo = undoButton() as HTMLElement;
    expect(undo.tagName).toBe("BUTTON");
    expect(undo.getAttribute("type")).toBe("button");
    expect(undo.className).toContain("min-h-[44px]");
    expect(undo.className).toContain("min-w-[44px]");
    expect(isPlain(undo)).toBe(true);
    expect(hasOwnBorder(undo)).toBe(false);
    expect(undo.closest("[data-result-line]")).toBe(resultLine());
    expect(screen.getAllByRole("button", { name: "Rückgängig" })).toHaveLength(1);
  });

  it("US-TAU-03 a tap on Rückgängig deletes the request with its own Idempotency-Key and puts the card back into the deck", async () => {
    const posts = server([card(1), card(2)]);
    open();
    await askFirst();
    await press("Rückgängig");
    expect(await screen.findByRole("heading", { name: "Echte Aloe 1" })).toBeTruthy();
    expect(screen.getByText("Karte 1 von 2")).toBeTruthy();
    expect(posts.undone).toEqual(["/exchange/match/o1/yes"]);
    expect(posts.undoKeys[0]).toBeTruthy();
    expect(undoButton()).toBeNull();
    expect(resultText()).toBe("");
    // Taken back, the request is not counted: the end card names the two declined cards only.
    await press(/^Ablehnen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    await press(/^Ablehnen:/);
    expect(await screen.findByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    expect(endCounts()).toBe("2 abgelehnt");
  });

  it("US-TAU-03 P-10 an answer that comes too late shows the text of the closed window and keeps the next card; the Rückgängig is gone", async () => {
    server([card(1), card(2)], undefined, [], undefined, async () =>
      response(409, { error: { code: "swap.undo_window_closed", text: "x" } }),
    );
    open();
    await askFirst();
    await press("Rückgängig");
    expect(await screen.findByText(/schon bei deinem Freund angekommen/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Echte Aloe 2", hidden: true })).toBeTruthy();
    expect(undoButton()).toBeNull();
    expect(resultText()).toBe("");
  });

  it("US-TAU-03 P-10 a request that does not exist any more says so", async () => {
    server([card(1), card(2)], undefined, [], undefined, async () =>
      response(404, { error: { code: "swap.not_found", text: "x" } }),
    );
    open();
    await askFirst();
    await press("Rückgängig");
    expect(
      await screen.findByText(
        "Diese Anfrage gibt es nicht. Sieh in der Tauschbörse unter „Anfragen“ nach.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Echte Aloe 2", hidden: true })).toBeTruthy();
    expect(undoButton()).toBeNull();
  });

  it("US-TAU-06 P-10 a refused Rückgängig comes as its own card on the next one, and the row has Weiter alone", async () => {
    server([card(1), card(2)], undefined, [], undefined, async () =>
      response(404, { error: { code: "swap.not_found", text: "x" } }),
    );
    open();
    await askFirst();
    await press("Rückgängig");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Diese Anfrage gibt es nicht.");
    // It is a card of the stack, not a message over the row, and it takes the focus (issue 3228).
    const row = screen.getByRole("button", { name: "Weiter" }).closest("[data-decision-row]");
    expect(row?.contains(alert)).toBe(false);
    expect(document.activeElement).toBe(alert);
    // The card under it is hidden and inert, and no button decides it.
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.getByRole("article", { hidden: true }).closest("[inert]")).not.toBeNull();
    expect(screen.queryByRole("button", { name: /^(Anfragen|Ablehnen|Später):/ })).toBeNull();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("US-TAU-06 Weiter passes the refusal card: the next card stands complete, nothing is written and no count changes", async () => {
    server([card(1), card(2)], async () =>
      response(500, { error: { code: "server.unknown", text: "x" } }),
    );
    open();
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("alert");
    const count = screen.getByText("Karte 1 von 2");
    await press("Weiter");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    const next = await current();
    expect(within(next).getByRole("heading", { name: "Echte Aloe 1" })).toBe(
      document.activeElement,
    );
    expect(next.closest("[inert]")).toBeNull();
    expect(screen.getByText("Karte 1 von 2")).toBe(count);
    for (const name of [/^Anfragen:/, /^Ablehnen:/, /^Später:/])
      expect(screen.getByRole("button", { name })).toBeTruthy();
  });

  it("US-TAU-06 a swipe passes the refusal card as Weiter does, and writes nothing", async () => {
    const posts = server([card(1), card(2)], async () =>
      response(500, { error: { code: "server.unknown", text: "x" } }),
    );
    open();
    await current();
    await press(/^Anfragen:/);
    const alert = await screen.findByRole("alert");
    fireEvent.pointerDown(alert, { clientX: 300, clientY: 100 });
    fireEvent.pointerMove(alert, { clientX: 40, clientY: 105 });
    fireEvent.pointerUp(alert, { clientX: 40, clientY: 105 });
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(await current()).toBeTruthy();
    expect(posts).toHaveLength(1);
    expect(posts.answers).toEqual([]);
  });

  it("US-TAU-06 the same refusal of a later answer is a new card with a new alert", async () => {
    server([card(1), card(2)], async () =>
      response(500, { error: { code: "server.unknown", text: "x" } }),
    );
    open();
    await current();
    await press(/^Anfragen:/);
    const first = await screen.findByRole("alert");
    await press("Weiter");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    await press(/^Anfragen:/);
    const second = await screen.findByRole("alert");
    expect(second).not.toBe(first);
    expect(document.activeElement).toBe(second);
  });

  it.each([
    ["Anfragen", /^Anfragen:/, "swap.not_found", /Diese Anfrage gibt es nicht\./],
    ["Ablehnen", /^Ablehnen:/, "server.unknown", /Fehler aufgetreten/],
  ])(
    "US-TAU-02 P-10 a Rückgängig of %s refused at the end of the deck shows the reason as an alert (issue 3020)",
    async (_label, action, code, reason) => {
      const refused = async () => response(404, { error: { code, text: "x" } });
      server(
        [card(1)],
        undefined,
        [],
        async (_id, method) =>
          method === "DELETE" ? refused() : response(200, { answeredOn: "2026-10-18" }),
        refused,
      );
      open();
      await current();
      await press(action);
      await screen.findByRole("heading", { name: "Für jetzt durch" });
      expect(screen.queryByRole("alert")).toBeNull();
      await press("Rückgängig");
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toMatch(reason);
      expect(screen.getByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    },
  );

  it("US-TAU-02 SG-FEED-03 the line and its Rückgängig go after 8 s, the card shows again and the request stays", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const posts = server([card(1), card(2)]);
    open();
    await askFirst();
    const line = resultLine();
    await advance(UNDO_MS - 500);
    expect(undoButton()).not.toBeNull();
    await advance(1000);
    expect(undoButton()).toBeNull();
    expect(resultText()).toBe("");
    expect(resultLine()).toBe(line);
    expect(line?.className).not.toContain("bg-card");
    expect([...posts]).toEqual(["/exchange/match/o1/yes"]);
    expect(posts.undone).toEqual([]);
  });

  it("US-TAU-02 the next answer replaces the line: a No on the next card leaves its own Rückgängig only, and the Yes before it stays", async () => {
    const posts = server([card(1), card(2), card(3)]);
    open();
    await askFirst();
    await press(/^Ablehnen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 3" });
    expect(resultText()).toBe("");
    expect(screen.getAllByRole("button", { name: "Rückgängig" })).toHaveLength(1);
    await press("Rückgängig");
    expect(await screen.findByRole("heading", { name: "Echte Aloe 2" })).toBeTruthy();
    expect(posts.answers).toEqual(["PUT o2 no", "DELETE o2"]);
    expect(posts.undone).toEqual([]);
  });

  it("US-TAU-02 a second Yes in the window takes over the line: Rückgängig takes back that request only", async () => {
    const posts = server([card(1), card(2), card(3)]);
    open();
    await askFirst();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 3" });
    expect(resultText()).toBe("Angefragt · Rückgängig");
    await press("Rückgängig");
    expect(await screen.findByRole("heading", { name: "Echte Aloe 2" })).toBeTruthy();
    expect(posts.undone).toEqual(["/exchange/match/o2/yes"]);
  });

  it("US-TAU-03 an offer that was requested already says so in the status and offers no Rückgängig, because nothing was written", async () => {
    server([card(1), card(2)], async () =>
      response(201, { outcome: "already_requested", swapId: null }),
    );
    open();
    await current();
    await press(/^Anfragen:/);
    expect(await screen.findByText("Schon angefragt: Echte Aloe 1.")).toBeTruthy();
    expect(undoButton()).toBeNull();
    expect(resultText()).toBe("");
  });

  it("US-TAU-02 at the end of the deck the Yes of the last card keeps its line and Rückgängig brings the card back", async () => {
    const posts = server([card(1)]);
    open();
    await current();
    await press(/^Anfragen:/);
    expect(await screen.findByRole("heading", { name: "Für jetzt durch" })).toBeTruthy();
    expect(resultText()).toBe("Angefragt · Rückgängig");
    expect(screen.getAllByRole("button", { name: "Rückgängig" })).toHaveLength(1);
    await press("Rückgängig");
    expect(await screen.findByRole("heading", { name: "Echte Aloe 1" })).toBeTruthy();
    expect(posts.undone).toEqual(["/exchange/match/o1/yes"]);
  });

  it("US-TAU-02 the keyboard reaches Rückgängig after the card and before the decision buttons, and Enter takes the request back", async () => {
    const posts = server([card(1), card(2)]);
    open();
    await askFirst();
    const undo = undoButton() as HTMLElement;
    const next = screen.getByRole("button", { name: /^Ablehnen:/ });
    expect(undo.compareDocumentPosition(next)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    // The deck moves the focus to the badge in an effect: wait for it, or it takes the focus from the button before Enter.
    const badge = within(resultLine() as HTMLElement).getByText("Angefragt");
    await waitFor(() => expect(document.activeElement).toBe(badge));
    undo.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(posts.undone).toEqual(["/exchange/match/o1/yes"]));
  });
});

describe("US-TAU-02 · US-QS-32 the focus after an answer of the match deck (SG-BASE-01, issue 3034)", () => {
  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** The badge "Angefragt" of the result line (the text of the line next to "Rückgängig"). */
  const badge = () => within(resultLine() as HTMLElement).getByText("Angefragt");
  const heading = (name: string) => screen.getByRole("heading", { name });

  it("US-TAU-02 SG-BASE-01 after Anfragen the focus lands on the badge 'Angefragt' of the line, not on the heading of the next card", async () => {
    server([card(1), card(2)]);
    open();
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    expect(resultText()).toBe("Angefragt · Rückgängig");
    // The focus moves in an effect after the card is shown: wait for it, do not read it at once.
    await waitFor(() => expect(document.activeElement).toBe(badge()));
    expect(document.activeElement).not.toBe(heading("Echte Aloe 2"));
    // The badge takes the focus by script only: it is no stop of the keyboard walk (tabindex -1).
    expect(badge().getAttribute("tabindex")).toBe("-1");
  });

  it("US-TAU-02 SG-BASE-01 from the badge the next Tab stop is Rückgängig, then the decision buttons", async () => {
    server([card(1), card(2)]);
    open();
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    // Tab starts from the badge: wait for the focus to be on it, or the Tab starts from the body.
    await waitFor(() => expect(document.activeElement).toBe(badge()));
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Rückgängig" }));
    for (const name of [/^Anfragen:/, /^Ablehnen:/, /^Später:/]) {
      await userEvent.tab();
      expect(document.activeElement).toBe(screen.getByRole("button", { name }));
    }
  });

  it("US-TAU-02 SG-BASE-01 a swipe to the right puts the focus on the badge too", async () => {
    server([card(1), card(2)]);
    open();
    await swipe(50, 250);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    await waitFor(() => expect(document.activeElement).toBe(badge()));
  });

  it("US-TAU-02 SG-BASE-01 the Yes of the last card puts the focus on the badge below 'Für jetzt durch'", async () => {
    server([card(1)]);
    open();
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Für jetzt durch" });
    await waitFor(() => expect(document.activeElement).toBe(badge()));
  });

  it("US-TAU-02 SC 2.4.3 an answer that is no new request keeps the focus on the heading of the next card", async () => {
    server([card(1), card(2)]);
    open();
    await current();
    await press(/^Ablehnen:/);
    const next = await screen.findByRole("heading", { name: "Echte Aloe 2" });
    await waitFor(() => expect(document.activeElement).toBe(next));
  });

  it("US-TAU-03 SC 2.4.3 an offer that was requested already has no line: the focus goes to the heading of the next card", async () => {
    server([card(1), card(2)], async () =>
      response(201, { outcome: "already_requested", swapId: null }),
    );
    open();
    await current();
    await press(/^Anfragen:/);
    const next = await screen.findByRole("heading", { name: "Echte Aloe 2" });
    expect(resultText()).toBe("");
    await waitFor(() => expect(document.activeElement).toBe(next));
  });

  it("US-TAU-02 SG-BASE-01 Rückgängig brings the card back and the focus to its heading", async () => {
    server([card(1), card(2)]);
    open();
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    await press("Rückgängig");
    const back = await screen.findByRole("heading", { name: "Echte Aloe 1" });
    expect(document.activeElement).toBe(back);
  });

  it("US-TAU-02 SG-BASE-01 when the 8 s window ends under the focus, the focus moves to the heading of the card and never falls to the body", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server([card(1), card(2)]);
    open();
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    // The fake clock holds back the effects of React: run them before the focus is read.
    await advance(0);
    expect(document.activeElement).toBe(badge());
    await advance(UNDO_MS + 500);
    expect(resultText()).toBe("");
    expect(document.activeElement).toBe(heading("Echte Aloe 2"));
  });

  it("US-TAU-02 SG-BASE-01 a focus that sits elsewhere when the window ends stays where it is", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server([card(1), card(2)]);
    open();
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    await advance(0);
    const no = screen.getByRole("button", { name: /^Ablehnen:/ });
    no.focus();
    await advance(UNDO_MS + 500);
    expect(resultText()).toBe("");
    expect(document.activeElement).toBe(no);
  });
});

describe("US-TAU-02 · US-QS-14 · P-10 issue 3228 what a refused write of the deck leaves behind", () => {
  const scrolled = vi.fn();
  beforeEach(() => {
    Element.prototype.scrollIntoView = scrolled;
  });
  afterEach(() => {
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    scrolled.mockReset();
  });
  const refused = async () => response(500, { error: { code: "server.unknown", text: "x" } });

  /** A final refusal of "Rückgängig" (issue 3248): the button leaves with it, and the focus goes to the error. */
  const gone = (code: string) => async () => response(404, { error: { code, text: "x" } });

  it("US-TAU-02 US-QS-14 after a refused Rückgängig in the middle of the deck the focus is on the error, not on the page", async () => {
    server([card(1), card(2)], undefined, [], undefined, gone("swap.not_found"));
    open();
    await current();
    await press(/^Anfragen:/);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
    await press("Rückgängig");
    const alert = await screen.findByRole("alert");
    expect(document.activeElement).toBe(alert);
  });

  it.each([
    ["Anfragen", /^Anfragen:/],
    ["Ablehnen", /^Ablehnen:/],
  ])(
    "US-TAU-02 US-QS-14 after a refused Rückgängig of %s at the end of the deck the focus is on the error, not on the page",
    async (_label, action) => {
      server(
        [card(1)],
        undefined,
        [],
        async (_id, method) =>
          method === "DELETE"
            ? gone("offer.not_found")()
            : response(200, { answeredOn: "2026-10-18" }),
        gone("swap.not_found"),
      );
      open();
      await current();
      await press(action);
      await screen.findByRole("heading", { name: "Für jetzt durch" });
      await press("Rückgängig");
      const alert = await screen.findByRole("alert");
      expect(document.activeElement).toBe(alert);
    },
  );

  it.each([
    ["Anfragen", /^Anfragen:/],
    ["Ablehnen", /^Ablehnen:/],
  ])(
    "US-TAU-02 US-QS-14 after a Rückgängig of %s a second try can pass, its button stays and keeps the focus (issue 3248)",
    async (_label, action) => {
      server(
        [card(1)],
        undefined,
        [],
        async (_id, method) =>
          method === "DELETE" ? refused() : response(200, { answeredOn: "2026-10-18" }),
        refused,
      );
      open();
      await current();
      await press(action);
      await screen.findByRole("heading", { name: "Für jetzt durch" });
      await press("Rückgängig");
      await screen.findByRole("alert");
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Rückgängig" }));
    },
  );

  it("US-TAU-02 P-10 the same refusal again is a new alert that comes into view again", async () => {
    server([], undefined, [entry(1, "no", "unavailable")], refused);
    open();
    await userEvent.click(await screen.findByRole("button", { name: /^Aus der Liste entfernen/ }));
    const first = await screen.findByRole("alert");
    expect(scrolled).toHaveBeenCalledTimes(1);
    await press(/^Aus der Liste entfernen/);
    await waitFor(() => expect(screen.getByRole("alert")).not.toBe(first));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(scrolled).toHaveBeenCalledTimes(2);
  });

  it("US-TAU-06 P-10 the error of an earlier try goes with the next successful removal from a list", async () => {
    let fail = true;
    server([], undefined, [entry(1, "no", "unavailable"), entry(2, "no", "unavailable")], () =>
      fail ? refused() : response(200, { undone: true }),
    );
    open();
    await userEvent.click(
      await screen.findByRole("button", { name: /^Aus der Liste entfernen: Echte Aloe 1/ }),
    );
    await screen.findByRole("alert");
    fail = false;
    await press(/^Aus der Liste entfernen: Echte Aloe 2/);
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(
      screen.getByText(answerLine("Echte Aloe 1 (Aloe vera 1) von Ben1 · 12.10.2026")),
    ).toBeTruthy();
  });
});

describe("US-QS-32 · US-TAU-02 a Rückgängig refused for good ends the line, another failure keeps it (issue 3248)", () => {
  const undoButton = () => screen.queryByRole("button", { name: "Rückgängig" });
  /** `DELETE …/answer` or `DELETE …/yes`: the first try gets no answer from the server, the second one succeeds. */
  const unreachableOnce = () => {
    let tries = 0;
    return async () =>
      tries++ === 0
        ? Promise.reject(new TypeError("Failed to fetch"))
        : response(200, { undone: true });
  };
  const answered = async (name: RegExp) => {
    await current();
    await press(name);
    await screen.findByRole("heading", { name: "Echte Aloe 2" });
  };

  it.each([
    ["Anfragen", /^Anfragen:/],
    ["Ablehnen", /^Ablehnen:/],
    ["Später", /^Später:/],
  ])(
    "US-QS-32 · US-TAU-02 after %s, a Rückgängig the server does not answer keeps the line, and the next try takes it back",
    async (_label, action) => {
      const down = unreachableOnce();
      server(
        [card(1), card(2)],
        undefined,
        [],
        async (_id, method) =>
          method === "DELETE" ? down() : response(200, { answeredOn: "2026-10-18" }),
        down,
      );
      open();
      await answered(action);
      await press("Rückgängig");
      expect((await screen.findByRole("alert")).textContent).toContain(
        errorText("network.not_reachable"),
      );
      expect(undoButton()).not.toBeNull();
      await press("Rückgängig");
      expect(await screen.findByRole("heading", { name: "Echte Aloe 1" })).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(undoButton()).toBeNull();
    },
  );

  it.each([
    ["Ablehnen", /^Ablehnen:/],
    ["Später", /^Später:/],
  ])(
    "US-QS-32 · US-TAU-02 after %s, an answer that is gone for good ends the line with the refusal",
    async (_label, action) => {
      server([card(1), card(2)], undefined, [], async (_id, method) =>
        method === "DELETE"
          ? response(404, { error: { code: "offer.not_found", text: "x" } })
          : response(200, { answeredOn: "2026-10-18" }),
      );
      open();
      await answered(action);
      await press("Rückgängig");
      expect((await screen.findByRole("alert")).textContent).toContain(
        errorText("offer.not_found"),
      );
      expect(undoButton()).toBeNull();
    },
  );
});

describe("US-QS-30 · US-TAU-02 offline the match deck writes nothing", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · offline a swipe answers nothing and the card stays; online it answers", async () => {
    const posts = server([card(1), card(2)]);
    open();
    await current();
    goOffline();
    await swipe(250, 100);
    await swipeUp(300, 120);
    await new Promise((done) => setTimeout(done, 400));
    expect(posts.answers).toEqual([]);
    expect([...posts]).toEqual([]);
    expect(screen.getByRole("heading", { name: "Echte Aloe 1" })).toBeTruthy();
    goOnline();
    await swipe(250, 100);
    expect(await screen.findByRole("heading", { name: "Echte Aloe 2" })).toBeTruthy();
    expect(posts.answers).toEqual(["PUT o1 no"]);
  });

  it("US-QS-30 · offline 'Rückgängig' of an answer says why and takes nothing back", async () => {
    const posts = server([card(1), card(2)]);
    open();
    await current();
    await press(/^Ablehnen:/);
    const undo = await screen.findByRole("button", { name: "Rückgängig" });
    goOffline();
    expectInactiveOffline(undo);
    await userEvent.click(undo);
    expect(posts.answers).toEqual(["PUT o1 no"]);
    goOnline();
    expect(undo.hasAttribute("aria-disabled")).toBe(false);
  });
});
