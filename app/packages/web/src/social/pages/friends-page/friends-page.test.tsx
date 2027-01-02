// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { errorText } from "@/shared/lib/error-text";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { EXCHANGE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { EQUIPMENT_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/device-address";
import { WISHLIST_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/wish-address";
import { filledIn, hasOwnBorder, isPlain, isTinted } from "@/shared/ui/button.roles";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import {
  forgetFriendCode,
  friendLinkPending,
  keepFriendLink,
  keptFriendCode,
} from "@/shared/platform/browser/friend-link";
import { setMarkFailure } from "../../feed/friends-banner/mark-failure";
import { FriendRequestsPage } from "../friend-requests-page/friend-requests-page";
import { FriendsHelpPage } from "../friends-help-page/friends-help-page";
import { FriendsNewsListPage } from "../friends-news-page/friends-news-page";
import { SharingPage } from "../sharing-page/sharing-page";
import {
  neverSharedNames,
  sharedFieldNames,
  sharedLine,
  SHARED_OTHER,
  type SharedKind,
} from "../../parts/shared-fields/shared-fields";
import { FriendsPage } from "./friends-page";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
  setViewportWidth(360);
});

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

type Req = {
  id: string;
  otherName: string | null;
  direction: string;
  status: string;
};
const req = (extra: Partial<Req> = {}): Req => ({
  id: "r1",
  otherName: "Ben",
  direction: "received",
  status: "requested",
  ...extra,
});

type Initial = {
  incoming?: Req[];
  outgoing?: Req[];
  friends?: unknown[];
  /** The count of the news banner; `"fail"` makes the banner request fail. */
  news?: number | "fail";
  /** Open offers of friends and cards of the match deck. */
  offers?: number;
  matching?: number;
  /** Replaces the specimens; `failSpecies` makes the bulk write for that species refuse. */
  specimens?: { id: string; speciesId: string; name: string; status: string }[];
  failSpecies?: string;
  /** Makes the photo choice of a plant refuse (US-SOZ-14 SP-8). */
  failPhotos?: boolean;
  /** "Alles privat" is on: the preview says everything is private (F-0373). */
  everythingPrivate?: boolean;
  /** The email address is not confirmed: the friend routes answer 403 `account.email_unconfirmed` until `confirm()` (US-ACC-01). */
  unconfirmed?: boolean;
};
type State = {
  incoming: Req[];
  outgoing: Req[];
  friends: unknown[];
  shared: { specimenId: string; photos: boolean }[];
  specimens: { id: string; speciesId: string; name: string; status: string }[];
  failSpecies?: string;
  failPhotos?: boolean;
  everythingPrivate?: boolean;
};
const SPECIMENS = [
  { id: "s1", speciesId: "sp1", name: "Zebra – M1", status: "plant" },
  { id: "s2", speciesId: "sp1", name: "Zebra – M2", status: "cutting" },
  { id: "s3", speciesId: "sp1", name: "Zebra – M3", status: "archived" },
];

/** What the preview reads (US-SOZ-04 PV-1): the shared specimens as a friend would see them, from the same state as the switches. */
function previewOf(state: State) {
  const shared = new Map(state.shared.map((r) => [r.specimenId, r.photos]));
  return {
    everythingPrivate: state.everythingPrivate === true,
    specimens: state.specimens
      .filter((s) => shared.has(s.id))
      .map((s) => ({
        id: s.id,
        speciesLatin: "Haworthia fasciata",
        speciesGerman: "Zebra-Haworthie",
        name: s.name,
        caughtAt: "2026-05-01",
        isCutting: s.status === "cutting",
        photoShared: shared.get(s.id) === true,
        photo: null,
      })),
  };
}

/**
 * The sharing writes of the fake server (US-SOZ-04, US-SOZ-14), like the real routes: a bulk action leaves the photo choice
 * of a plant that is shared, and a share of one plant stores the photo choice it names, off without one.
 */
function writeSharing(
  state: State,
  path: string,
  body: { share?: string; photos?: boolean },
): Promise<Response> {
  const id = path.split("/").pop() as string;
  const bulk = path.includes("/species/");
  if (bulk && id === state.failSpecies)
    return response(500, { error: { code: "internal", text: "raw" } });
  if (state.failPhotos && body.photos !== undefined)
    return response(500, { error: { code: "internal", text: "raw" } });
  if (path.endsWith("/photos")) {
    // The photo route (US-SOZ-14 SP-2): it switches the photo of a shared plant only, and refuses a plant that is not shared.
    const row = state.shared.find((r) => r.specimenId === path.split("/")[3]);
    if (!row) return response(409, { error: { code: "sharing.not_shared", text: "raw" } });
    row.photos = body.photos ?? false;
    return response(200, { share: "friends", photos: row.photos });
  }
  const ids = bulk
    ? state.specimens.filter((s) => s.speciesId === id && s.status !== "archived").map((s) => s.id)
    : [id];
  const kept = new Map(state.shared.map((r) => [r.specimenId, r.photos]));
  const photosOf = (specimenId: string) =>
    !bulk && specimenId === id ? (body.photos ?? false) : (kept.get(specimenId) ?? false);
  state.shared =
    body.share === "friends"
      ? [...new Set([...kept.keys(), ...ids])].map((specimenId) => ({
          specimenId,
          photos: photosOf(specimenId),
        }))
      : state.shared.filter((r) => !ids.includes(r.specimenId));
  return response(200, { share: body.share, changed: ids.length, photos: body.photos ?? false });
}

/** The writes of the fake server; the state changes like the real one would. */
function write(
  state: State,
  path: string,
  body: { code?: string; decision?: string; share?: string; photos?: boolean },
) {
  if (path === "/friends/invitations")
    return response(201, {
      id: "c1",
      code: "ABCD-EFGH-JKMN-PQRS-TVWX-YZ01",
      expiresAt: "2026-10-13T10:00:00.000Z",
    });
  if (path === "/friends/requests") {
    if (body.code === "BAD")
      return response(409, { error: { code: "friend.code_used", text: "raw" } });
    if (body.code === "TWICE")
      return response(409, { error: { code: "idempotency.key_conflict", text: "raw" } });
    state.outgoing = [req({ direction: "sent", otherName: "Anna" })];
    return response(201, state.outgoing[0]);
  }
  if (path.startsWith("/sharing/")) return writeSharing(state, path, body);
  // The sender takes an open request back on both sides (US-SOZ-02 SR-1): it leaves the sent requests at once.
  const withdrawn = /^\/friends\/requests\/([^/]+)\/withdraw$/.exec(path);
  if (withdrawn) {
    state.outgoing = state.outgoing.filter((r) => r.id !== withdrawn[1]);
    return response(200, { status: "withdrawn" });
  }
  if (path.endsWith("/end")) {
    state.friends = [];
    return response(200, { status: "ended" });
  }
  state.incoming = [];
  if (body.decision === "accept")
    state.friends = [
      { id: "f1", name: "Ben", since: "2026-10-06T12:00:00.000Z", sharedSpecies: null },
    ];
  return response(200, { status: body.decision === "accept" ? "confirmed" : "declined" });
}

/** The reads behind the counts of the exchange tiles. */
function exchangeResponse(path: string, initial: Initial) {
  if (path === "/exchange/offers")
    return response(200, {
      offers: Array.from({ length: initial.offers ?? 0 }, (_, i) => ({ id: `o${i}` })),
    });
  if (path === "/exchange/match")
    return response(200, {
      cards: Array.from({ length: initial.matching ?? 0 }, (_, i) => ({ offerId: `o${i}` })),
      entries: [],
    });
  return undefined;
}

/** The answer of the friend routes while the email address is not confirmed (US-ACC-01), else nothing. */
function unconfirmedReply(initial: Initial, path: string) {
  if (!initial.unconfirmed || !path.startsWith("/friends")) return undefined;
  const code = "account.email_unconfirmed";
  return response(403, { error: { code, text: errorText(code) } });
}

/** A fake server with the reads and writes of the page. */
function fakeServer(initial: Initial = {}) {
  const state: State = {
    incoming: initial.incoming ?? [],
    outgoing: initial.outgoing ?? [],
    friends: initial.friends ?? [],
    shared: [],
    specimens: initial.specimens ?? SPECIMENS,
    ...(initial.failSpecies ? { failSpecies: initial.failSpecies } : {}),
    ...(initial.failPhotos ? { failPhotos: true } : {}),
    ...(initial.everythingPrivate ? { everythingPrivate: true } : {}),
  };
  const calls: { path: string; body: unknown }[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (init && init.method !== "GET") {
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ path, body });
      return write(state, path, body);
    }
    if (path === "/friends/requests")
      return response(200, { incoming: state.incoming, outgoing: state.outgoing });
    if (path === "/friends") return response(200, { friends: state.friends });
    if (path === "/feed/banner" && initial.news === "fail") return response(500, {});
    if (path === "/feed/banner")
      return response(200, {
        firstVisit: false,
        count: initial.news ?? 0,
        items: [],
        asOf: "2026-10-06T10:00:00.000Z",
      });
    if (path === "/feed")
      return response(200, {
        asOf: "2026-10-06T10:00:00.000Z",
        events: [],
        hint: { text: "Nichts Neues.", nextAction: "Schau später wieder vorbei." },
      });
    const exchange = exchangeResponse(path, initial);
    if (exchange) return exchange;
    if (path === "/specimens") return response(200, { specimens: state.specimens });
    if (path === "/sharing") return response(200, { shared: state.shared });
    if (path === "/sharing/preview") return response(200, previewOf(state));
    return response(404, {});
  });
  // The email address is not confirmed yet: every friend route refuses, before anything else answers (US-ACC-01).
  const answer = fetchFn.getMockImplementation() as typeof fetch;
  fetchFn.mockImplementation(async (url, init) => {
    const unconfirmed = unconfirmedReply(initial, new URL(String(url)).pathname);
    return unconfirmed ?? answer(url, init);
  });
  vi.stubGlobal("fetch", fetchFn);
  return { fetchFn, calls };
}

type Options = {
  calm?: boolean;
  swapLock?: { purpose: string; condition: string };
  token?: () => Promise<string | undefined>;
};

/** The pages below "Freunde" (US-QS-32, HIG: a list is a pushed page), by the name in their address. */
const SUBPAGES = ["requests", "news", "sharing", "help"];

/**
 * Renders the page at its address: a name of a page below Freunde opens that page as a link or a reload would, `add` opens the
 * layer of the friends page (US-QS-15).
 */
function show(sheet?: string, options: Options = {}, from = "") {
  const sub = sheet !== undefined && SUBPAGES.includes(sheet) ? sheet : undefined;
  const query = [!sub && sheet && `sheet=${sheet}`, from && `from=${from}`]
    .filter(Boolean)
    .join("&");
  return showAt(sub ? `/friends/${sub}` : `/friends${query ? `?${query}` : ""}`, options);
}

/** Renders the pages of Freunde at an address, as a link, a reload or an old bookmark would open them. */
function showAt(address: string, options: Options = {}) {
  return render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={[address]}>
        <Routes>
          <Route
            path="/friends"
            element={<FriendsPage api="http://api" token={token} {...options} />}
          />
          <Route
            path="/friends/requests"
            element={<FriendRequestsPage api="http://api" token={token} />}
          />
          <Route
            path="/friends/news"
            element={<FriendsNewsListPage api="http://api" token={token} />}
          />
          <Route path="/friends/sharing" element={<SharingPage api="http://api" token={token} />} />
          <Route path="/friends/help" element={<FriendsHelpPage />} />
        </Routes>
      </MemoryRouter>
    </AnnouncerProvider>,
  );
}

/** The text of a row as it reads: the no-break space of a count and the gap between title and meta line are plain spaces. */
const read = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, " ").trim();

/** What the shared live region says (DS-69). */
const said = () => document.querySelector(".sr-only[aria-live=polite]")?.textContent?.trim() ?? "";

const friend = (n: number) => ({
  id: `f${n}`,
  name: `Freund${n}`,
  since: "2026-10-06T12:00:00.000Z",
  sharedSpecies: null,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
  setMarkFailure(null);
});

describe("US-SOZ-01 US-SOZ-02 page Freunde", () => {
  it("US-SOZ-02 shows the open requests with the display name only, and next steps when there are none (P-09)", async () => {
    fakeServer();
    show("requests");
    expect(await screen.findByText(/Keine offene Anfrage\./)).toBeTruthy();
    // The requests are a page of their own: the way back to Freunde is its chevron (SG-NAV-04).
    expect(screen.getByRole("heading", { level: 1, name: "Anfragen" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zurück zu Freunde" }).getAttribute("href")).toBe(
      "/friends",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-SOZ-02 accepting a request makes the person a friend and says so", async () => {
    const { calls } = fakeServer({ incoming: [req()] });
    show("requests");
    await userEvent.click(await screen.findByRole("button", { name: "Annehmen: Anfrage von Ben" }));
    expect(await screen.findByText(/Du bist jetzt mit Ben befreundet/)).toBeTruthy();
    expect(calls[0]).toEqual({ path: "/friends/requests/r1/answer", body: { decision: "accept" } });
    expect(screen.queryByRole("button", { name: /annehmen/ })).toBeNull();
    // The answer reloads the page: nothing waits for an answer any more (P-10).
    expect(await screen.findByText("Keine offene Anfrage.")).toBeTruthy();
  });

  it("US-SOZ-02 declining sends the answer and tells the receiver what the other side learns", async () => {
    const { calls } = fakeServer({ incoming: [req()] });
    show("requests");
    await userEvent.click(await screen.findByRole("button", { name: "Ablehnen: Anfrage von Ben" }));
    expect(await screen.findByText(/nur, dass sie nicht angenommen wurde/)).toBeTruthy();
    expect(calls[0]?.body).toEqual({ decision: "decline" });
  });

  it("US-QS-32 · SG-BTN-02 a request holds a tinted 'Annehmen' and a plain 'Ablehnen', no filled button and no border", async () => {
    fakeServer({ incoming: [req()] });
    show("requests");
    const accept = await screen.findByRole("button", { name: "Annehmen: Anfrage von Ben" });
    const decline = screen.getByRole("button", { name: "Ablehnen: Anfrage von Ben" });
    expect(isTinted(accept)).toBe(true);
    expect(isPlain(decline)).toBe(true);
    expect(hasOwnBorder(accept) || hasOwnBorder(decline)).toBe(false);
    expect(filledIn(document.body)).toHaveLength(0);
  });

  it("US-SOZ-02 a request I sent that was declined shows only 'Nicht angenommen'", async () => {
    fakeServer({ outgoing: [req({ direction: "sent", otherName: "Anna", status: "declined" })] });
    show("requests");
    const list = await screen.findByRole("grid", { name: "Anfragen" });
    expect(within(list).getByText("Nicht angenommen")).toBeTruthy();
    expect(within(list).getByText("Anfrage an Anna")).toBeTruthy();
  });

  it("US-SOZ-02 a person without a stored name stays 'Name unbekannt' (P-08)", async () => {
    fakeServer({ incoming: [req({ otherName: null })] });
    show("requests");
    expect(await screen.findByText(/Name unbekannt möchte/)).toBeTruthy();
  });

  it("US-SOZ-01 IL-1 creates an invitation and shows its link and code once, with the end of validity", async () => {
    fakeServer();
    show("add");
    await userEvent.click(await screen.findByRole("button", { name: "Link erstellen" }));
    expect((await screen.findByLabelText("Dein Freundescode")).textContent).toBe(
      "ABCD-EFGH-JKMN-PQRS-TVWX-YZ01",
    );
    expect(screen.getByText("Einmal gültig, bis 13.10.2026.")).toBeTruthy();
    expect(screen.getByText("Link und Code siehst du nur jetzt.")).toBeTruthy();
  });

  it("US-SOZ-01 US-SOZ-02 SR-7 sends a request with a code: the layer closes, the request is listed as sent", async () => {
    const { calls } = fakeServer();
    show("add");
    await userEvent.click(await screen.findByRole("tab", { name: "Code eingeben" }));
    await userEvent.type(await screen.findByLabelText("Freundescode"), "ABCD-EFGH");
    await userEvent.click(screen.getByRole("button", { name: "Anfrage senden" }));
    expect(await screen.findByRole("button", { name: "Rückgängig: Anfrage an Anna" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls[0]).toEqual({ path: "/friends/requests", body: { code: "ABCD-EFGH" } });
    await userEvent.click(screen.getByRole("link", { name: /^Anfragen/ }));
    const list = await screen.findByRole("grid", { name: "Anfragen" });
    expect(within(list).getByText("Anfrage an Anna")).toBeTruthy();
  });

  it("US-QS-32 · F-0005 · US-SOZ-02 SR-9 · SR-12 a sent request says its result once, through its undo row: no toast, the form is gone", async () => {
    fakeServer();
    show("add");
    await userEvent.click(await screen.findByRole("tab", { name: "Code eingeben" }));
    await userEvent.type(screen.getByLabelText("Freundescode"), "ABCD-EFGH");
    await userEvent.click(screen.getByRole("button", { name: "Anfrage senden" }));
    const result = "Anfrage gesendet. Sobald die Person sie annimmt, seid ihr befreundet.";
    await screen.findByRole("button", { name: "Rückgängig: Anfrage an Anna" });
    await waitFor(() => expect(said()).toBe(result));
    // The live region says it; no other element repeats the sentence, and there is no assertive region (no toast, SG-FEED-01).
    expect(
      screen.queryAllByText(result).filter((e) => e.closest("[aria-live]") === null),
    ).toHaveLength(0);
    expect(document.querySelector("[aria-live=assertive]")).toBeNull();
    expect(screen.getByText("Gesendet")).toBeTruthy();
  });

  it("US-QS-32 · SG-BASE-01 the focus does not fall to the body when 'Anfrage senden' is tapped: the button stays focusable while it sends, and a second tap sends nothing (issue 2464, F-0094)", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    const { calls, fetchFn } = fakeServer();
    const plain = fetchFn.getMockImplementation();
    fetchFn.mockImplementation(async (url, init) => {
      if (new URL(String(url)).pathname === "/friends/requests" && init?.method === "POST")
        await gate;
      return plain ? plain(url, init) : new Response("{}", { status: 404 });
    });
    // The layer opens from its control, as a keeper opens it: the control takes the focus back when the layer closes.
    show();
    const opener = await screen.findByRole("button", { name: "Freund hinzufügen" });
    await userEvent.click(opener);
    await userEvent.click(await screen.findByRole("tab", { name: "Code eingeben" }));
    await userEvent.type(await screen.findByLabelText("Freundescode"), "ABCD-EFGH");
    const send = screen.getByRole("button", { name: "Anfrage senden" });
    await userEvent.click(send);
    // US-QS-32, SG-BTN-04: the label stays; the spinner beside it says "Sichert …" to a screen reader.
    const sending = await screen.findByRole("button", { name: /^Sichert … ?Anfrage senden$/ });
    expect(sending).toBe(send);
    expect(sending.getAttribute("aria-busy")).toBe("true");
    expect(sending.getAttribute("aria-disabled")).toBe("true");
    expect(sending.hasAttribute("disabled")).toBe(false);
    expect(document.activeElement).toBe(sending);
    await userEvent.click(sending);
    release();
    await screen.findByRole("button", { name: "Rückgängig: Anfrage an Anna" });
    expect(calls.filter((c) => c.path === "/friends/requests")).toHaveLength(1);
    // The layer closed with the send and gives the focus back to its opener: it is not lost to the body (SG-BASE-01).
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it("US-QS-32 · P-10 a request that cannot be sent at all (the sign-in is gone) is not silent: it shows at the code field with the German text, no toast", async () => {
    const { calls } = fakeServer();
    let signedOut = false;
    show("add", { token: async () => (signedOut ? undefined : "tok") });
    await userEvent.click(await screen.findByRole("tab", { name: "Code eingeben" }));
    await userEvent.type(await screen.findByLabelText("Freundescode"), "ABCD-EFGH");
    signedOut = true;
    await userEvent.click(screen.getByRole("button", { name: "Anfrage senden" }));
    expect((await screen.findByText(/Melde dich neu an/)).closest("[role=alert]")).not.toBeNull();
    expect(document.querySelector("[aria-live=assertive]")?.textContent ?? "").toBe("");
    expect(calls.filter((c) => c.path === "/friends/requests")).toEqual([]);
    expect(said()).toBe("");
  });

  it("US-QS-32 · P-10 a refused invitation code shows under its button with the German text of its code, no toast", async () => {
    const { fetchFn } = fakeServer();
    const base = fetchFn.getMockImplementation();
    fetchFn.mockImplementation(async (url, init) =>
      new URL(String(url)).pathname === "/friends/invitations"
        ? response(500, { error: { code: "server.unexpected", text: "raw" } })
        : (base?.(url, init) ?? response(404, {})),
    );
    show("add");
    await userEvent.click(await screen.findByRole("button", { name: "Link erstellen" }));
    const alert = await screen.findByRole("alert");
    expect(alert.closest("section")?.getAttribute("aria-label")).toBe("Freund einladen");
    expect(alert.textContent).not.toContain("raw");
    expect(document.querySelector("[aria-live=assertive]")?.textContent ?? "").toBe("");
    expect(said()).toBe("");
  });

  it("US-SOZ-01 an empty code is refused before sending; a refused code shows its German text at the field (P-10)", async () => {
    const { calls } = fakeServer();
    show("add");
    await userEvent.click(await screen.findByRole("tab", { name: "Code eingeben" }));
    await userEvent.click(await screen.findByRole("button", { name: "Anfrage senden" }));
    expect(await screen.findByText("Gib den Freundescode ein.")).toBeTruthy();
    expect(calls).toEqual([]);
    await userEvent.type(screen.getByLabelText("Freundescode"), "BAD");
    await userEvent.click(screen.getByRole("button", { name: "Anfrage senden" }));
    expect(await screen.findByText(/Freundescode wurde schon benutzt/)).toBeTruthy();
    expect(screen.queryByText("raw")).toBeNull();
  });

  it("US-QS-03 · P-10 a key conflict of the request is an alert above the field with 'Hinweis schließen', which frees the key and returns the focus to the send button", async () => {
    fakeServer();
    show("add");
    await userEvent.click(await screen.findByRole("tab", { name: "Code eingeben" }));
    await userEvent.type(await screen.findByLabelText("Freundescode"), "TWICE");
    const send = screen.getByRole("button", { name: "Anfrage senden" });
    await userEvent.click(send);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Deine erste Eingabe ist gesichert.");
    expect(screen.getByLabelText("Freundescode").getAttribute("aria-invalid")).not.toBe("true");
    await userEvent.click(within(alert).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.activeElement).toBe(send);
  });

  it("US-SOZ-02 shows no collection data of a friend, only name and start (P-05)", async () => {
    fakeServer({
      friends: [{ id: "f1", name: "Ben", since: "2026-10-06T12:00:00.000Z", sharedSpecies: null }],
    });
    show("friends");
    const list = await screen.findByRole("grid", { name: "Freunde" });
    expect(plain(list.textContent)).toBe("BBen seit 06.10.2026 · gemeinsame Arten unbekannt");
  });

  it("US-QS-32 each friend is one link to the friend's collection, named by its visible text, with a chevron", async () => {
    fakeServer({
      friends: [{ id: "f1", name: "Ben", since: "2026-10-06T12:00:00.000Z", sharedSpecies: 7 }],
    });
    show("friends");
    const row = await screen.findByRole("link", { name: /Ben seit 06\.10\.2026/ });
    expect(row.getAttribute("href")).toBe("/friends/f1");
    expect(plain(row.textContent)).toBe("BBen seit 06.10.2026 · 7 gemeinsame Arten");
    expect(row.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    // The row is the only control: no second link or button stands in it (US-QS-32, SG-TOUCH-02).
    expect(row.querySelectorAll("a, button")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Freundschaft beenden/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Sammlung ansehen/ })).toBeNull();
  });

  it("US-QS-08 · WCAG 2.5.3 the bulk buttons' accessible names contain their visible text, each shows only while it can change something", async () => {
    fakeServer();
    show("sharing");
    const share = await screen.findByRole("button", { name: "Alle teilen" });
    expect(share.textContent).toBe("Alle teilen");
    expect(screen.queryByRole("button", { name: "Alle zurückziehen" })).toBeNull();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Zebra – M1 mit Freunden teilen" }),
    );
    const withdraw = await screen.findByRole("button", { name: "Alle zurückziehen" });
    expect(withdraw.textContent).toBe("Alle zurückziehen");
  });

  it("US-QS-07 shows each friend with a decorative initials avatar, the name stays the text", async () => {
    fakeServer({
      friends: [{ id: "f1", name: "Ben", since: "2026-10-06T12:00:00.000Z", sharedSpecies: null }],
    });
    show("friends");
    const list = await screen.findByRole("grid", { name: "Freunde" });
    expect(within(list).queryByRole("img")).toBeNull();
    expect(within(list).getByText("B").getAttribute("aria-hidden")).toBe("true");
    expect(within(list).getByText("Ben")).toBeTruthy();
  });

  it("US-QS-32 the friends list no longer ends a friendship: the end waits on the friend's collection page", async () => {
    const { calls } = fakeServer({
      friends: [{ id: "f1", name: "Ben", since: "2026-10-06T12:00:00.000Z", sharedSpecies: null }],
    });
    show("friends");
    await screen.findByRole("link", { name: /Ben seit/ });
    expect(screen.queryByRole("button", { name: /Freundschaft beenden/ })).toBeNull();
    expect(screen.queryByText(/alle Freigaben gelten dann nicht mehr/)).toBeNull();
    expect(calls).toEqual([]);
  });

  it("US-SOZ-01 · P-09 US-QS-20 the next action comes first: 'Freund hinzufügen' stands before the rows, the friends, the exchange and the help", async () => {
    fakeServer({ friends: [friend(1)] });
    show();
    const add = await screen.findByRole("button", { name: "Freund hinzufügen" });
    const order = [
      add,
      screen.getByRole("link", { name: /^Anfragen/ }),
      screen.getByRole("link", { name: /^Neu bei Freunden/ }),
      await screen.findByRole("link", { name: /^Freund1 seit/ }),
      screen.getByRole("link", { name: /^Tauschbörse/ }),
      screen.getByRole("link", { name: /^Was Freunde sehen/ }),
      screen.getByRole("link", { name: "Freunde und Freigaben" }),
    ];
    for (let i = 1; i < order.length; i += 1)
      expect(order[i - 1]?.compareDocumentPosition(order[i] as Node)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
  });

  it("US-SOZ-04 everything is private by default; sharing a specimen says what friends see, withdrawing says when it takes effect", async () => {
    const { calls } = fakeServer();
    show("sharing");
    const box = await screen.findByRole("switch", { name: "Zebra – M1 mit Freunden teilen" });
    expect(box.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/Alles ist privat, bis du es freigibst/)).toBeTruthy();
    // One row per plant with a trailing switch and no heading of the species above it (SG-LIST-03, US-QS-32).
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Zebra" })).toBeNull();
    expect(box.closest("li")?.querySelector("svg, img")).toBeTruthy();
    await userEvent.click(box);
    expect(
      await screen.findByText(/Freigegeben: Freunde sehen diese Pflanze ab jetzt/),
    ).toBeTruthy();
    expect(calls[0]).toEqual({ path: "/sharing/specimens/s1", body: { share: "friends" } });
    await vi.waitFor(() =>
      expect(
        screen
          .getByRole("switch", { name: "Zebra – M1 mit Freunden teilen" })
          .getAttribute("aria-checked"),
      ).toBe("true"),
    );
    await userEvent.click(screen.getByRole("switch", { name: "Zebra – M1 mit Freunden teilen" }));
    expect(await screen.findByText(/ab dem nächsten Abruf nicht mehr/)).toBeTruthy();
    expect(calls[1]).toEqual({ path: "/sharing/specimens/s1", body: { share: "private" } });
  });

  it("US-SOZ-04 PV-8 a switch that saves reads the preview again, which then shows the stored state", async () => {
    const { fetchFn } = fakeServer();
    show("sharing");
    expect(await screen.findByText("Du teilst noch nichts. Freunde sehen nichts.")).toBeTruthy();
    const reads = () =>
      fetchFn.mock.calls.filter(([url]) => new URL(String(url)).pathname === "/sharing/preview");
    expect(reads()).toHaveLength(1);
    await userEvent.click(
      await screen.findByRole("switch", { name: "Zebra – M1 mit Freunden teilen" }),
    );
    const card = screen.getByRole("region", { name: "So sehen Freunde dich" });
    expect(await within(card).findByText("Zebra – M1")).toBeTruthy();
    expect(within(card).queryByText(/Du teilst noch nichts/)).toBeNull();
    expect(reads()).toHaveLength(2);
  });

  it("US-SOZ-04 PV-6 · P-09 'Pflanzen teilen' of the empty preview moves the focus to the first switch; without a plant the line has no action", async () => {
    fakeServer();
    show("sharing");
    await userEvent.click(await screen.findByRole("button", { name: "Pflanzen teilen" }));
    expect(document.activeElement).toBe(
      screen.getByRole("switch", { name: "Zebra – M1 mit Freunden teilen" }),
    );
    cleanup();
    fakeServer({ specimens: [] });
    show("sharing");
    expect(await screen.findByText("Du teilst noch nichts. Freunde sehen nichts.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pflanzen teilen" })).toBeNull();
  });

  it("US-SOZ-04 PV-8 · US-QS-32 · SG-STATE-03 · P-10 a refused save shows the error card and leaves the preview as it was, the switches usable", async () => {
    fakeServer({ failSpecies: "sp1" });
    show("sharing");
    await userEvent.click(await screen.findByRole("button", { name: "Alle teilen" }));
    await userEvent.click(screen.getByRole("button", { name: /^2\s+Pflanzen teilen$/ }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(errorText("internal"));
    expect(hasErrorMark(alert)).toBe(true);
    const card = screen.getByRole("region", { name: "So sehen Freunde dich" });
    expect(
      await within(card).findByText("Du teilst noch nichts. Freunde sehen nichts."),
    ).toBeTruthy();
    expect(within(card).queryByText("Zebra – M1")).toBeNull();
    expect(screen.getByRole("switch", { name: "Zebra – M1 mit Freunden teilen" })).toBeTruthy();
  });

  it("US-SOZ-04 PV-10 a preview that cannot load says so in its card and leaves the switches usable (P-10)", async () => {
    const { fetchFn } = fakeServer();
    const answer = fetchFn.getMockImplementation();
    fetchFn.mockImplementation(async (url, init) =>
      new URL(String(url)).pathname === "/sharing/preview"
        ? response(500, { error: { code: "internal", text: "raw" } })
        : (answer as typeof fetch)(url, init),
    );
    show("sharing");
    expect(await screen.findByText(/Die Vorschau konnte gerade nicht geladen werden/)).toBeTruthy();
    expect(
      await screen.findByRole("switch", { name: "Zebra – M1 mit Freunden teilen" }),
    ).toBeTruthy();
  });

  it("US-SOZ-04 · US-QS-20 · US-QS-32 archived specimens are not offered; 'Alle teilen' asks first with a verb button and never widens without it, 'Alle zurückziehen' acts at once", async () => {
    const { calls } = fakeServer();
    show("sharing");
    await screen.findByRole("switch", { name: "Zebra – M2 mit Freunden teilen" });
    expect(screen.queryByRole("switch", { name: /M3/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Alle teilen" }));
    const alert = screen.getByRole("dialog", { name: /^2\s+Pflanzen mit Freunden teilen\?$/ });
    expect(within(alert).getByText(/Freunde sehen: /)).toBeTruthy();
    expect(within(alert).queryByRole("button", { name: /^Ja/ })).toBeNull();
    expect(calls).toEqual([]);
    await userEvent.click(within(alert).getByRole("button", { name: "Abbrechen" }));
    expect(calls).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Alle teilen" }));
    await userEvent.click(screen.getByRole("button", { name: /^2\s+Pflanzen teilen$/ }));
    expect(await screen.findByText(/Alle Pflanzen sind für Freunde freigegeben/)).toBeTruthy();
    expect(calls[0]).toEqual({ path: "/sharing/species/sp1", body: { share: "friends" } });
    await userEvent.click(await screen.findByRole("button", { name: "Alle zurückziehen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((await screen.findAllByText("Alle zurückgezogen")).length).toBeGreaterThan(0);
  });

  it("US-SOZ-04 · US-QS-20 · P-10 a bulk action refused on the 2nd of 3 species says how far it got and the switches show the real state", async () => {
    const specimens = ["sp1", "sp2", "sp3"].map((sp, n) => ({
      id: `s${n}`,
      speciesId: sp,
      name: `Art${n} – M1`,
      status: "plant",
    }));
    const { calls } = fakeServer({ specimens, failSpecies: "sp2" });
    show("sharing");
    await userEvent.click(await screen.findByRole("button", { name: "Alle teilen" }));
    await userEvent.click(screen.getByRole("button", { name: /^3\s+Pflanzen teilen$/ }));
    expect(await screen.findByText("1 von 3 Arten geändert, 2 nicht.")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(errorText("internal"));
    expect(calls.map((c) => c.path)).toEqual(["/sharing/species/sp1", "/sharing/species/sp2"]);
    const on = async (name: string) =>
      (await screen.findByRole("switch", { name })).getAttribute("aria-checked") === "true";
    await vi.waitFor(async () => expect(await on("Art0 – M1 mit Freunden teilen")).toBe(true));
    expect(await on("Art1 – M1 mit Freunden teilen")).toBe(false);
    expect(await on("Art2 – M1 mit Freunden teilen")).toBe(false);
  });

  it("US-SOZ-03 shows the number of shared caught species of a friend, and unknown without sharing (P-08)", async () => {
    fakeServer({
      friends: [
        { id: "f1", name: "Ben", since: "2026-10-06T12:00:00.000Z", sharedSpecies: 2 },
        { id: "f2", name: "Cleo", since: "2026-10-06T12:00:00.000Z", sharedSpecies: 0 },
      ],
    });
    show("friends");
    expect(await screen.findByText(/^2 gemeinsame Arten$/)).toBeTruthy();
    expect(screen.getByText(/^0 gemeinsame Arten$/)).toBeTruthy();
  });

  it("US-QS-32 a friend is one flat row of the group: a row height of 44 px or more, the meta line is one line of text", async () => {
    fakeServer({
      friends: [{ id: "f1", name: "Ben", since: "2026-10-06T12:00:00.000Z", sharedSpecies: null }],
    });
    show("friends");
    const list = await screen.findByRole("grid", { name: "Freunde" });
    const item = within(list).getByRole("row");
    const link = within(item).getByRole("link", { name: /Ben/ });
    expect(link.className).toContain("min-h-11");
    expect(plain(link.querySelector("span.text-muted-foreground")?.textContent)).toBe(
      "seit 06.10.2026 · gemeinsame Arten unbekannt",
    );
    // The group is one flat list: the rows touch and a hairline separates them (no card per row).
    expect(list.className).toContain("[&>li:first-child]:rounded-t-card");
    expect(list.className).toContain("[&>li+li]:before:inset-x-4");
  });

  it("US-QS-15 SG-TYPE-05 at 360 px the date of the friendship and the shared species are one part each, so neither breaks inside (issue 2640)", async () => {
    fakeServer({
      friends: [{ id: "f1", name: "Ben", since: "2026-10-06T12:00:00.000Z", sharedSpecies: 7 }],
    });
    show("friends");
    const link = await screen.findByRole("link", { name: /Ben seit 06\.10\.2026/ });
    const parts = Array.from(link.querySelectorAll<HTMLElement>("[data-meta-part]"));
    expect(parts.map((p) => plain(p.textContent))).toEqual([
      "seit 06.10.2026 ·",
      "7 gemeinsame Arten",
    ]);
    // The text and the name of the link keep their order (WCAG 2.5.3).
    expect(plain(parts[0]?.parentElement?.textContent)).toBe(
      "seit 06.10.2026 · 7 gemeinsame Arten",
    );
  });

  it("US-QS-14 the title sits on the page background like the other destinations, not inside a card", async () => {
    fakeServer();
    const { container } = show();
    await screen.findByText("Noch keine Freunde");
    expect((container.firstElementChild as HTMLElement).className).not.toContain("bg-card");
  });

  it("US-QS-32 · SG-FEED-01 · P-10 a failed mark of the news shows as an alert at the top of the page, no toast, and its close removes it", async () => {
    fakeServer({ friends: [friend(1)], news: 3 });
    act(() => setMarkFailure("Die Neuigkeiten sind nicht als gelesen markiert, sie bleiben neu."));
    show();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("sind nicht als gelesen markiert");
    expect(alert.closest(".fixed")).toBeNull();
    expect(document.querySelector("[aria-live=assertive]")).toBeNull();
    await userEvent.click(within(alert).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-QS-20 · US-QS-15 · F-0247 the first screen: heading, one filled action, the counted rows, the friends, the exchange, what friends see and one line of help", async () => {
    fakeServer({
      incoming: [req(), req({ id: "r2", otherName: "Cleo" })],
      friends: [friend(1)],
      news: 3,
      offers: 4,
      matching: 2,
    });
    show();
    expect(await screen.findByRole("heading", { name: "Freunde", level: 1 })).toBeTruthy();
    expect((await screen.findByRole("button", { name: "Freund hinzufügen" })).className).toContain(
      "bg-primary",
    );
    // The counts are there from the first frame, one read with the page: no row moves when a count arrives (F-0247).
    expect(read(await screen.findByRole("link", { name: /^Anfragen/ }))).toBe(
      "Anfragen 2 warten auf deine Antwort",
    );
    expect(read(screen.getByRole("link", { name: /^Neu bei Freunden/ }))).toBe(
      "Neu bei Freunden 3 neue Pflanzen",
    );
    expect(
      await screen.findByRole("heading", { name: "Meine Freunde · 1", level: 2 }),
    ).toBeTruthy();
    expect(read(screen.getByRole("link", { name: /^Tauschbörse/ }))).toBe("Tauschbörse 4 Angebote");
    expect(screen.getByRole("link", { name: /^Tauschbörse/ }).getAttribute("href")).toBe(
      "/friends/exchange",
    );
    expect(read(screen.getByRole("link", { name: /^Passende Angebote/ }))).toBe(
      "Passende Angebote 2 passende Angebote",
    );
    expect(screen.getByRole("link", { name: /^Passende Angebote/ }).getAttribute("href")).toBe(
      "/friends/match",
    );
    // "Meine Freunde" is no row that opens a layer: the friends are the page.
    expect(screen.queryByRole("button", { name: /^Meine Freunde/ })).toBeNull();
    const sharing = screen.getByRole("link", { name: /^Was Freunde sehen/ });
    expect(read(sharing)).toBe("Was Freunde sehen 0 von 2 Pflanzen geteilt");
    expect(sharing.getAttribute("href")).toBe("/friends/sharing");
    expect(screen.getByText(/Ohne deine Freigabe sieht niemand etwas\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Freunde und Freigaben" }).getAttribute("href")).toBe(
      "/friends/help",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    // Only the one action is filled: the rows are neutral (DS-58).
    const filled = screen.getAllByRole("button").filter((b) => b.className.includes("bg-primary "));
    // The action is the icon button "+" of the page header (SG-HEAD-05): its name is its aria-label, it has no text.
    expect(filled.map((b) => b.getAttribute("aria-label"))).toEqual(["Freund hinzufügen"]);
  });

  it("US-QS-32 · F-0247 every row of the page is a row of a group that opens a page, and the rows are no buttons that open a layer", async () => {
    fakeServer({ incoming: [], friends: [friend(1)], news: 0, offers: 0, matching: 0 });
    show();
    const requests = await screen.findByRole("link", { name: /^Anfragen/ });
    const news = screen.getByRole("link", { name: /^Neu bei Freunden/ });
    expect(requests.closest("ul")).toBe(news.closest("ul"));
    expect(requests.closest("ul")?.children).toHaveLength(2);
    const exchange = screen.getByRole("link", { name: /^Tauschbörse/ });
    const match = screen.getByRole("link", { name: /^Passende Angebote/ });
    expect(exchange.closest("ul")).toBe(match.closest("ul"));
    expect(
      screen.queryByRole("button", { name: /^(Anfragen|Neu bei Freunden|Tauschbörse)/ }),
    ).toBeNull();
    expect(read(exchange)).toBe("Tauschbörse Keine Angebote");
  });

  it("US-QS-20 · issue 2419 a count of 0 reads as a quiet line, 1 as the singular, and the rows open their pages", async () => {
    fakeServer({ incoming: [], friends: [friend(1)], news: 0 });
    show();
    expect(read(await screen.findByRole("link", { name: /^Anfragen/ }))).toBe(
      "Anfragen Nichts zu beantworten",
    );
    expect(read(screen.getByRole("link", { name: /^Neu bei Freunden/ }))).toBe(
      "Neu bei Freunden Nichts Neues",
    );
    cleanup();
    fakeServer({ incoming: [req()], friends: [friend(1)], news: 1 });
    show();
    expect(read(await screen.findByRole("link", { name: /^Anfragen/ }))).toBe(
      "Anfragen 1 wartet auf deine Antwort",
    );
    expect(read(screen.getByRole("link", { name: /^Neu bei Freunden/ }))).toBe(
      "Neu bei Freunden 1 neue Pflanze",
    );
    await userEvent.click(screen.getByRole("link", { name: /^Anfragen/ }));
    expect(await screen.findByRole("heading", { name: "Anfragen", level: 1 })).toBeTruthy();
  });

  it("US-QS-20 calm mode shows the rows with their names but no counts, and asks for no offers", async () => {
    const { fetchFn } = fakeServer({
      friends: [friend(1)],
      incoming: [req()],
      news: 3,
      offers: 4,
      matching: 2,
    });
    show(undefined, { calm: true });
    expect((await screen.findByRole("link", { name: /^Anfragen/ })).textContent).toBe("Anfragen");
    expect(screen.getByRole("link", { name: /^Neu bei Freunden/ }).textContent).toBe(
      "Neu bei Freunden",
    );
    expect(screen.getByRole("link", { name: "Tauschbörse" }).textContent).toBe("Tauschbörse");
    expect(screen.getByRole("link", { name: "Passende Angebote" }).textContent).toBe(
      "Passende Angebote",
    );
    expect(fetchFn.mock.calls.some(([u]) => String(u).includes("/exchange/"))).toBe(false);
    expect(fetchFn.mock.calls.some(([u]) => String(u).includes("/feed/banner"))).toBe(false);
  });

  it("US-QS-20 · US-ONB-05 locked exchange rows say what they do and what is missing, show no count, and still lead to the lock page", async () => {
    const { fetchFn } = fakeServer({ friends: [friend(1)], offers: 4, matching: 2 });
    show(undefined, {
      swapLock: { purpose: "Tausche Pflanzen.", condition: "Braucht noch 3 Pflanzen." },
    });
    const exchange = await screen.findByRole("link", { name: /^Tauschbörse/ });
    expect(read(exchange)).toBe("Tauschbörse Tausche Pflanzen. Braucht noch 3 Pflanzen.");
    expect(exchange.getAttribute("href")).toBe("/friends/exchange");
    expect(read(screen.getByRole("link", { name: /^Passende Angebote/ }))).toContain(
      "Braucht noch 3 Pflanzen.",
    );
    expect(fetchFn.mock.calls.some(([u]) => String(u).includes("/exchange/"))).toBe(false);
  });

  it("US-QS-32 · F-0247 · P-10 a count of the exchange that cannot load reads unbekannt instead of a number", async () => {
    const { fetchFn } = fakeServer({ friends: [friend(1)] });
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      new URL(String(url)).pathname.startsWith("/exchange/")
        ? response(500, {})
        : fetchFn(url, init),
    );
    show();
    expect(read(await screen.findByRole("link", { name: /^Tauschbörse/ }))).toBe(
      "Tauschbörse unbekannt",
    );
    expect(read(screen.getByRole("link", { name: /^Passende Angebote/ }))).toBe(
      "Passende Angebote unbekannt",
    );
  });

  it("US-QS-32 · F-0248 · P-09 without a friend and without a request the page is the empty state with its one filled action, and the row of sharing", async () => {
    fakeServer();
    show();
    expect(await screen.findByRole("heading", { name: "Noch keine Freunde" })).toBeTruthy();
    expect(
      screen.getByText("Freunde findest du über einen Code, den ihr austauscht."),
    ).toBeTruthy();
    // The action of an empty state shows once on the view (SG-STATE-01).
    const add = screen.getAllByRole("button", { name: "Freund hinzufügen" });
    expect(add).toHaveLength(1);
    expect(add[0]?.className).toContain("bg-primary");
    // The rows of the requests and the exchange come with the first friend or the first request (F-0248).
    expect(screen.queryByRole("link", { name: /^Anfragen/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Neu bei Freunden/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Tauschbörse/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: /^Meine Freunde/ })).toBeNull();
    // The one row below the empty state shows its count in every state (F-0249).
    expect(read(screen.getByRole("link", { name: /^Was Freunde sehen/ }))).toBe(
      "Was Freunde sehen 0 von 2 Pflanzen geteilt",
    );
  });

  it("US-QS-32 · F-0248 the first request brings the rows of the page even before the first friend", async () => {
    fakeServer({ outgoing: [req({ direction: "sent", otherName: "Anna" })] });
    show();
    expect(read(await screen.findByRole("link", { name: /^Anfragen/ }))).toBe(
      "Anfragen 1 gesendet",
    );
    expect(screen.getByRole("link", { name: /^Tauschbörse/ })).toBeTruthy();
  });

  it("US-QS-20 · issue 2419 the empty state's 'Freund hinzufügen' opens the layer, and with a friend the page shows the action once too", async () => {
    fakeServer();
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Freund hinzufügen" }));
    expect(await screen.findByRole("dialog", { name: "Freund hinzufügen" })).toBeTruthy();
    cleanup();
    fakeServer({ friends: [friend(1)] });
    show();
    expect(await screen.findAllByRole("button", { name: "Freund hinzufügen" })).toHaveLength(1);
  });

  it("US-QS-32 · F-0247 · P-10 a news count that cannot load reads unbekannt instead of a number", async () => {
    fakeServer({ friends: [friend(1)], news: "fail" });
    show();
    expect(read(await screen.findByRole("link", { name: /^Neu bei Freunden/ }))).toBe(
      "Neu bei Freunden unbekannt",
    );
  });

  it("US-QS-32 · HIG each page below Freunde opens from its row and from its address, as a page with the way back, not as a sheet", async () => {
    fakeServer({ friends: [friend(1)] });
    for (const [sheet, title] of [
      ["requests", "Anfragen"],
      ["news", "Neu bei Freunden"],
      ["sharing", "Was Freunde sehen"],
      ["help", "Freunde und Freigaben"],
    ] as const) {
      show(sheet);
      expect(await screen.findByRole("heading", { level: 1, name: title }), sheet).toBeTruthy();
      expect(screen.getByRole("link", { name: "Zurück zu Freunde" }).getAttribute("href")).toBe(
        "/friends",
      );
      expect(screen.queryByRole("dialog")).toBeNull();
      cleanup();
    }
    show();
    await userEvent.click(await screen.findByRole("link", { name: /^Anfragen/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Anfragen" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-32 · P-10 the old addresses ?sheet=requests, news, sharing and help lead to the pages that replaced them", async () => {
    fakeServer({ friends: [friend(1)] });
    for (const [sheet, title] of [
      ["requests", "Anfragen"],
      ["news", "Neu bei Freunden"],
      ["sharing", "Was Freunde sehen"],
      ["help", "Freunde und Freigaben"],
    ] as const) {
      showAt(`/friends?sheet=${sheet}`);
      expect(await screen.findByRole("heading", { level: 1, name: title }), sheet).toBeTruthy();
      cleanup();
    }
  });

  it("US-QS-20 the layer 'Freund hinzufügen' has the two tabs 'Einladen' and 'Code eingeben'", async () => {
    fakeServer();
    show("add");
    const invite = await screen.findByRole("tab", { name: "Einladen" });
    const code = screen.getByRole("tab", { name: "Code eingeben" });
    expect(invite.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("button", { name: "Link erstellen" })).toBeTruthy();
    await userEvent.click(code);
    expect(code.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByLabelText("Freundescode")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Link erstellen" })).toBeNull();
  });

  it("US-QS-32 · F-0254 · F-0256 the help page tells the way to a friend, and what friends see and never see, from the one list of shared fields (QG-D2, P-05)", async () => {
    fakeServer();
    show("help");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Freunde und Freigaben" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Freunde findest du nur über einen Link oder Code, den du außerhalb der App weitergibst. Wer ihn nutzt, schickt dir eine Anfrage. Erst wenn du sie annimmst, seid ihr befreundet. Dabei seht ihr den Anzeigenamen voneinander.",
      ),
    ).toBeTruthy();
    const sees = screen.getByRole("region", { name: "Freunde sehen von geteilten Pflanzen" });
    expect(
      within(sees)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([...sharedFieldNames(), "Foto, wenn du es freigibst"]);
    const never = screen.getByRole("region", { name: "Freunde sehen nie" });
    expect(
      within(never)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(neverSharedNames());
    expect(screen.queryByText(/Das neueste Foto einer Pflanze/)).toBeNull();
    expect(
      screen.getByText("Ein Zurückziehen gilt, sobald dein Freund die Seite neu lädt."),
    ).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Abruf|;/);
    // "Alles privat" is a link to the setting, not a word to find (F-0254), and lands on its switch (F-0373).
    expect(screen.getByRole("link", { name: "Alles privat" }).getAttribute("href")).toBe(
      "/account/settings/privacy",
    );
  });

  it("US-SOZ-04 the help page lists every kind of data a friend can see: a row for each kind of share with what friends see of it (P-05, issue 2960)", async () => {
    fakeServer();
    show("help");
    const list = await screen.findByRole("region", { name: "Freunde sehen, wenn du es teilst" });
    const rows = within(list).getAllByRole("listitem");
    // One row for each kind of `SHARED_OTHER`: a new kind without a row of its own fails here.
    const kinds = Object.keys(SHARED_OTHER) as SharedKind[];
    expect(rows).toHaveLength(kinds.length);
    kinds.forEach((kind, i) => expect(rows[i]?.textContent).toContain(sharedLine(kind)));
    expect(rows.map((li) => li.textContent?.replace(/Freunde sehen: .*$/, "").trim())).toEqual([
      "Geräte",
      "Gesuchte Wünsche",
      "Angebote",
    ]);
    // A read page: the rows lead nowhere.
    expect(within(list).queryAllByRole("link")).toEqual([]);
  });

  it("US-QS-20 · US-QS-15 the friends are one scrolling list: every friend, a counted heading, no pages at a tablet width either", async () => {
    setViewportWidth(1024);
    fakeServer({ friends: [1, 2, 3, 4, 5].map(friend) });
    show();
    const list = await screen.findByRole("grid", { name: "Freunde" });
    expect(within(list).getAllByRole("row")).toHaveLength(5);
    expect(screen.getByRole("heading", { name: "Meine Freunde · 5" })).toBeTruthy();
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Zurück|Weiter)$/ })).toBeNull();
    expect(screen.getByText("Freund5")).toBeTruthy();
  });

  it("US-QS-20 · SG-NAV-02 an old position in the address (?from=9) is dropped: the friends start at the first one", async () => {
    fakeServer({ friends: [1, 2, 3, 4, 5].map(friend) });
    show(undefined, {}, "9");
    expect(await screen.findByText("Freund1")).toBeTruthy();
  });

  it("US-QS-20 · issue 2419 the friends are the page: the old layer 'Meine Freunde' opens nothing", async () => {
    fakeServer({ friends: [friend(1)] });
    show("friends");
    expect(await screen.findByRole("heading", { name: "Meine Freunde · 1" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-15 · US-QS-20 the requests are one scroll list too, and an old address with a position shows the list from its start", async () => {
    setViewportWidth(1024);
    fakeServer({
      incoming: [1, 2, 3, 4, 5].map((n) => req({ id: `r${n}`, otherName: `Person${n}` })),
    });
    show("requests", {}, "9");
    expect(await screen.findByText(/Person1 möchte/)).toBeTruthy();
    expect(screen.getByText(/Person5 möchte/)).toBeTruthy();
    expect(screen.queryByText(/Seite \d+ von \d+/)).toBeNull();
  });
});

describe("US-SOZ-14 the keeper shares a plant's photo with friends, plant by plant", () => {
  const SHARE = "Zebra – M1 mit Freunden teilen";
  const PHOTO = "Foto von Zebra – M1 teilen";
  const previewReads = (fetchFn: ReturnType<typeof fakeServer>["fetchFn"]) =>
    fetchFn.mock.calls.filter(([url]) => new URL(String(url)).pathname === "/sharing/preview");
  const checked = (name: string) =>
    screen.getByRole("switch", { name }).getAttribute("aria-checked") === "true";
  const sharePlant = async () => {
    await userEvent.click(await screen.findByRole("switch", { name: SHARE }));
    await vi.waitFor(() => expect(checked(SHARE)).toBe(true));
  };

  it("US-SOZ-14 SP-3 a plant that is private shows its photo switch inactive with the reason; sharing the plant makes it usable", async () => {
    fakeServer();
    show("sharing");
    const photo = await screen.findByRole("switch", { name: PHOTO });
    expect(photo.getAttribute("aria-disabled")).toBe("true");
    expect(photo.getAttribute("aria-checked")).toBe("false");
    expect(screen.getAllByText("Nur für geteilte Pflanzen.")).toHaveLength(2);
    await sharePlant();
    await vi.waitFor(() =>
      expect(screen.getByRole("switch", { name: PHOTO }).getAttribute("aria-disabled")).toBeNull(),
    );
    expect(screen.getAllByText("Nur für geteilte Pflanzen.")).toHaveLength(1);
  });

  it("US-SOZ-14 SP-2 SP-8 the photo switch keeps the share, stores the photo choice, and the preview reads again and shows it", async () => {
    const { calls, fetchFn } = fakeServer();
    show("sharing");
    await sharePlant();
    const card = screen.getByRole("region", { name: "So sehen Freunde dich" });
    expect(await within(card).findByText(/Foto nicht geteilt/)).toBeTruthy();
    const reads = previewReads(fetchFn).length;
    await userEvent.click(screen.getByRole("switch", { name: PHOTO }));
    expect(
      await screen.findByText(/Foto freigegeben: Freunde sehen das neueste Foto/),
    ).toBeTruthy();
    expect(calls[1]).toEqual({
      path: "/sharing/specimens/s1/photos",
      body: { photos: true },
    });
    await vi.waitFor(() => expect(checked(PHOTO)).toBe(true));
    expect(await within(card).findByText(/Foto geteilt/)).toBeTruthy();
    expect(previewReads(fetchFn).length).toBeGreaterThan(reads);
    expect(checked(SHARE)).toBe(true);
    await userEvent.click(screen.getByRole("switch", { name: PHOTO }));
    expect(
      await screen.findByText(/Foto zurückgezogen: Freunde sehen es ab dem nächsten Abruf/),
    ).toBeTruthy();
    expect(calls[2]?.body).toEqual({ photos: false });
    await vi.waitFor(() => expect(checked(PHOTO)).toBe(false));
    expect(await within(card).findByText(/Foto nicht geteilt/)).toBeTruthy();
  });

  it("US-SOZ-14 SP-2 the photo choice of one plant changes no other plant", async () => {
    fakeServer({
      specimens: [
        { id: "s1", speciesId: "sp1", name: "Zebra – M1", status: "plant" },
        { id: "s2", speciesId: "sp1", name: "Zebra – M2", status: "plant" },
      ],
    });
    show("sharing");
    await sharePlant();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Zebra – M2 mit Freunden teilen" }),
    );
    await vi.waitFor(() => expect(checked("Zebra – M2 mit Freunden teilen")).toBe(true));
    await userEvent.click(screen.getByRole("switch", { name: PHOTO }));
    await vi.waitFor(() => expect(checked(PHOTO)).toBe(true));
    expect(checked("Foto von Zebra – M2 teilen")).toBe(false);
  });

  it("US-SOZ-14 SP-8 · P-10 a refused photo save leaves the switch and the preview as they were, and the page says so", async () => {
    const { calls } = fakeServer({ failPhotos: true });
    show("sharing");
    await sharePlant();
    const card = screen.getByRole("region", { name: "So sehen Freunde dich" });
    expect(await within(card).findByText(/Foto nicht geteilt/)).toBeTruthy();
    await userEvent.click(screen.getByRole("switch", { name: PHOTO }));
    expect((await screen.findByRole("alert")).textContent).toContain(errorText("internal"));
    expect(calls[1]?.body).toEqual({ photos: true });
    expect(checked(PHOTO)).toBe(false);
    expect(checked(SHARE)).toBe(true);
    expect(within(card).queryByText(/Foto geteilt/)).toBeNull();
    expect(screen.getByRole("switch", { name: PHOTO }).getAttribute("aria-disabled")).toBeNull();
  });

  it("US-SOZ-14 SP-8 · P-10 a photo switch of a plant that another tab withdrew is refused with sharing.not_shared: the alert shows its text and the switch stays off", async () => {
    const { calls } = fakeServer();
    show("sharing");
    await sharePlant();
    // Another tab withdraws the plant; this page still shows it as shared.
    await fetch("http://api/sharing/specimens/s1", {
      method: "PUT",
      body: JSON.stringify({ share: "private" }),
    });
    await userEvent.click(screen.getByRole("switch", { name: PHOTO }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      errorText("sharing.not_shared"),
    );
    expect(calls[2]).toEqual({ path: "/sharing/specimens/s1/photos", body: { photos: true } });
    expect(checked(PHOTO)).toBe(false);
  });

  it("US-SOZ-14 SP-3 withdrawing a plant drops its photo choice: sharing it again starts with the photo off", async () => {
    fakeServer();
    show("sharing");
    await sharePlant();
    await userEvent.click(screen.getByRole("switch", { name: PHOTO }));
    await vi.waitFor(() => expect(checked(PHOTO)).toBe(true));
    await userEvent.click(screen.getByRole("switch", { name: SHARE }));
    await vi.waitFor(() => expect(checked(SHARE)).toBe(false));
    expect(checked(PHOTO)).toBe(false);
    expect(screen.getByRole("switch", { name: PHOTO }).getAttribute("aria-disabled")).toBe("true");
    await sharePlant();
    expect(checked(PHOTO)).toBe(false);
  });

  it("US-SOZ-14 SP-6 · P-05 the help page says when a withdrawal takes effect, in one sentence without the word Abruf", async () => {
    fakeServer();
    show("help");
    expect(
      await screen.findByText("Ein Zurückziehen gilt, sobald dein Freund die Seite neu lädt."),
    ).toBeTruthy();
  });

  it("US-SOZ-14 SP-9 the bulk action sends no photo choice, and a plant that has its photo on keeps it", async () => {
    const { calls } = fakeServer();
    show("sharing");
    await sharePlant();
    await userEvent.click(screen.getByRole("switch", { name: PHOTO }));
    await vi.waitFor(() => expect(checked(PHOTO)).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: "Alle teilen" }));
    await userEvent.click(screen.getByRole("button", { name: /^2\s+Pflanzen teilen$/ }));
    expect(await screen.findByText(/Alle Pflanzen sind für Freunde freigegeben/)).toBeTruthy();
    expect(calls[2]).toEqual({ path: "/sharing/species/sp1", body: { share: "friends" } });
    await vi.waitFor(() => expect(checked("Foto von Zebra – M2 teilen")).toBe(false));
    expect(checked("Zebra – M2 mit Freunden teilen")).toBe(true);
    expect(checked(PHOTO)).toBe(true);
  });
});

describe("US-QS-32 the page 'Was Freunde sehen' lists the plants, the other shares and says when everything is private", () => {
  it("US-QS-32 F-0259 a plant is one row: its own name as title and a switch named by the plant, counted in the section title", async () => {
    fakeServer();
    show("sharing");
    const box = await screen.findByRole("switch", { name: "Zebra – M1 mit Freunden teilen" });
    const row = box.closest("li") as HTMLElement;
    expect(read(row)).toContain("Zebra – M1");
    expect(screen.getByRole("heading", { name: /^Pflanzen\s+0 von 2$/ })).toBeTruthy();
  });

  it("US-QS-32 F-0261 the other shares (devices, wishes, offers) are rows to their setting, each says what friends see of it", async () => {
    fakeServer();
    show("sharing");
    const names = [
      [/^Geräte/, EQUIPMENT_MODE_ADDRESS, /Typ, Name, Modell/],
      [/^Gesuchte Wünsche/, WISHLIST_MODE_ADDRESS, /Art\./],
      [/^Angebote/, EXCHANGE_PATH, /Art, Name der Pflanze, Angebotsform.*Ruhephase und Fotos/],
    ] as const;
    for (const [name, to, line] of names) {
      const link = await screen.findByRole("link", { name });
      expect(link.getAttribute("href")).toBe(to);
      expect(read(link)).toMatch(line);
      expect(link.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    }
  });

  it("US-SOZ-04 US-QS-32 F-0373 while 'Alles privat' is on the page says so with the way to its switch, and the plants stay switchable but dimmed", async () => {
    fakeServer({ everythingPrivate: true });
    show("sharing");
    const note = await screen.findAllByText(/Alles privat/);
    expect(note.length).toBeGreaterThan(0);
    const link = screen.getAllByRole("link", { name: /Zu den Einstellungen/ })[0] as HTMLElement;
    expect(link.getAttribute("href")).toBe("/account/settings/privacy");
    const box = await screen.findByRole("switch", { name: "Zebra – M1 mit Freunden teilen" });
    expect(box.getAttribute("aria-disabled")).not.toBe("true");
    expect(box.closest("li")?.querySelector(".opacity-50")).not.toBeNull();
  });
});

describe("US-SOZ-01 IL-6 IL-7 a link opens the layer at 'Code eingeben' once the page has its data", () => {
  const link = () => {
    window.history.replaceState(null, "", "/friends#friend-code=ABCDEFGHJKMNPQRSTVWXYZ01");
    keepFriendLink();
  };
  afterEach(() => {
    forgetFriendCode();
    window.sessionStorage.clear();
  });

  it("US-SOZ-01 IL-6 a signed-in keeper opening a link gets the layer 'Freund hinzufügen' at 'Code eingeben' with the code filled in, and nothing is sent", async () => {
    const { calls } = fakeServer();
    link();
    show();
    const field = (await screen.findByLabelText("Freundescode")) as HTMLInputElement;
    expect(field.value).toBe("ABCD-EFGH-JKMN-PQRS-TVWX-YZ01");
    expect(screen.getByRole("dialog", { name: "Freund hinzufügen" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Code eingeben" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(calls).toEqual([]);
    expect(window.location.href).not.toContain("ABCD");
  });

  it("US-SOZ-01 IL-6 a page without a kept code opens no layer", async () => {
    fakeServer();
    show();
    await screen.findByText("Noch keine Freunde");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-SOZ-01 IL-6 the layer opens once per link: after the keeper closes it, it stays closed", async () => {
    fakeServer();
    link();
    const { rerender } = show();
    await userEvent.click(await screen.findByRole("button", { name: "Schließen" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    rerender(
      <AnnouncerProvider>
        <MemoryRouter initialEntries={["/friends"]}>
          <FriendsPage api="http://api" token={token} />
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    await screen.findByText("Noch keine Freunde");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(keptFriendCode()).toBe("ABCD-EFGH-JKMN-PQRS-TVWX-YZ01");
  });

  it("US-SOZ-01 IL-6 a layer that is open already shows the code and settles the request: closing it does not open it again", async () => {
    fakeServer();
    link();
    show("add");
    const field = (await screen.findByLabelText("Freundescode")) as HTMLInputElement;
    expect(field.value).toBe("ABCD-EFGH-JKMN-PQRS-TVWX-YZ01");
    await waitFor(() => expect(friendLinkPending()).toBe(false));
    await userEvent.click(screen.getByRole("button", { name: "Schließen" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await screen.findByText("Noch keine Freunde");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(keptFriendCode()).toBe("ABCD-EFGH-JKMN-PQRS-TVWX-YZ01");
  });

  it("US-SOZ-01 IL-6 a link that arrives while the keeper is on the page gets the layer 'Freund hinzufügen' once", async () => {
    fakeServer();
    show();
    await screen.findByText("Noch keine Freunde");
    act(() => link());
    const field = (await screen.findByLabelText("Freundescode")) as HTMLInputElement;
    expect(field.value).toBe("ABCD-EFGH-JKMN-PQRS-TVWX-YZ01");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(friendLinkPending()).toBe(false);
  });

  it("US-SOZ-01 IL-7 an unconfirmed email address shows that state, keeps the code and opens the tab after the confirmation in the same session", async () => {
    fakeServer({ unconfirmed: true });
    link();
    show();
    expect(
      await screen.findByText(
        "Bestätige zuerst deine E-Mail-Adresse. Danach sendest du hier die Anfrage.",
      ),
    ).toBeTruthy();
    expect(keptFriendCode()).toBe("ABCD-EFGH-JKMN-PQRS-TVWX-YZ01");
    expect(screen.queryByRole("dialog")).toBeNull();
    // The address is confirmed: the same page asks again and the layer opens with the kept code.
    fakeServer();
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    const field = (await screen.findByLabelText("Freundescode")) as HTMLInputElement;
    expect(field.value).toBe("ABCD-EFGH-JKMN-PQRS-TVWX-YZ01");
  });

  it("US-SOZ-01 IL-7 without a kept code the unconfirmed state keeps the text of its error code", async () => {
    fakeServer({ unconfirmed: true });
    show();
    expect(await screen.findByText(errorText("account.email_unconfirmed"))).toBeTruthy();
    expect(screen.queryByText(/Danach sendest du hier die Anfrage/)).toBeNull();
  });
});

describe("US-SOZ-02 withdraw of a sent request on the page", () => {
  const sent = (extra: Partial<Req> = {}) =>
    req({ id: "o1", direction: "sent", otherName: "Anna", ...extra });

  it("US-SOZ-02 SR-8 the requests row counts the sent requests that wait for an answer", async () => {
    fakeServer({ outgoing: [sent()] });
    show();
    expect(read(await screen.findByRole("link", { name: /^Anfragen/ }))).toBe(
      "Anfragen 1 gesendet",
    );
  });

  it("US-SOZ-02 SR-8 the requests row shows both counts when a request waits for my answer and another one is sent", async () => {
    fakeServer({ incoming: [req()], outgoing: [sent()] });
    show();
    expect(read(await screen.findByRole("link", { name: /^Anfragen/ }))).toBe(
      "Anfragen 1 wartet auf deine Antwort · 1 gesendet",
    );
  });

  it("US-SOZ-02 SR-8 a declined request is not counted as sent: the row says there is nothing to answer", async () => {
    fakeServer({ outgoing: [sent({ status: "declined" })] });
    show();
    expect(read(await screen.findByRole("link", { name: /^Anfragen/ }))).toBe(
      "Anfragen Nichts zu beantworten",
    );
  });

  it("US-SOZ-02 SR-10 the sent requests stand first in the list, in the order of the server, and a declined one has no withdraw button", async () => {
    fakeServer({
      incoming: [req({ id: "r2", otherName: "Ben" })],
      outgoing: [sent(), sent({ id: "o2", otherName: "Clara", status: "declined" })],
    });
    show("requests");
    const list = await screen.findByRole("grid", { name: "Anfragen" });
    const text = read(list);
    expect(text.indexOf("Anfrage an Anna")).toBeLessThan(text.indexOf("Anfrage an Clara"));
    expect(text.indexOf("Anfrage an Clara")).toBeLessThan(text.indexOf("Ben möchte"));
    expect(
      within(list).getByRole("button", { name: "Zurückziehen: Anfrage an Anna" }),
    ).toBeTruthy();
    expect(within(list).getByText("Nicht angenommen")).toBeTruthy();
    expect(
      within(list).queryByRole("button", { name: "Zurückziehen: Anfrage an Clara" }),
    ).toBeNull();
  });

  it("US-SOZ-02 SR-9 SR-11 the undo row of a sent request takes it back on both sides and says the result once, without an undo", async () => {
    const { calls } = fakeServer();
    show("add");
    await userEvent.click(await screen.findByRole("tab", { name: "Code eingeben" }));
    await userEvent.type(await screen.findByLabelText("Freundescode"), "ABCD-EFGH");
    await userEvent.click(screen.getByRole("button", { name: "Anfrage senden" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Rückgängig: Anfrage an Anna" }),
    );
    const result = "Anfrage an Anna zurückgezogen.";
    await waitFor(() => expect(said()).toBe(result));
    expect(calls).toContainEqual({ path: "/friends/requests/r1/withdraw", body: {} });
    expect(screen.queryByRole("button", { name: "Rückgängig: Anfrage an Anna" })).toBeNull();
    expect(screen.getByText(result, { selector: "span" })).toBeTruthy();
    expect(screen.queryByText("Gesendet")).toBeNull();
    expect(screen.queryByText(/^Anfragen 1 gesendet$/)).toBeNull();
  });

  it("US-SOZ-02 SR-10 SR-11 withdrawing from the requests layer leaves the row with its result and no undo, and the row is gone from the counts", async () => {
    const { calls } = fakeServer({ outgoing: [sent()] });
    show("requests");
    await userEvent.click(
      await screen.findByRole("button", { name: "Zurückziehen: Anfrage an Anna" }),
    );
    const list = await screen.findByRole("grid", { name: "Anfragen" });
    await waitFor(() =>
      expect(within(list).getByText("Anfrage an Anna zurückgezogen.")).toBeTruthy(),
    );
    expect(within(list).queryByRole("button", { name: /Rückgängig|Zurückziehen/ })).toBeNull();
    expect(calls).toContainEqual({ path: "/friends/requests/o1/withdraw", body: {} });
    await waitFor(() => expect(said()).toBe("Anfrage an Anna zurückgezogen."));
  });
});
