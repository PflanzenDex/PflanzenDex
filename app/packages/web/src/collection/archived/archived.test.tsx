// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ArchivedEntry, SpecimenCard } from "@pflanzendex/core";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation, useNavigate, type InitialEntry } from "react-router";
import { findCardButton, openArchive, plantPage } from "../specimens/tests/plants-test-helpers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FORM_KINDS, formOf } from "../plants-screen/plant-layers/plant-forms/address/form-address";
import { archiveSpecimen, loadArchived, restoreSpecimen, setArchivedReason } from "./archived-api";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { CollectionPage } from "../collection-page/collection-page";
import { ARCHIVE_PATH, viewTitle } from "@/shared/patterns/navigation/navigation/navigation";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { EMPTY_DISTRIBUTION } from "../insights/distribution-test-helpers";
import { answerCardRead } from "../specimens/tests/cards-fake";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";

// US-BES-07: archive and restore in the UI (jsdom, server simulated).
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const card = (id: string, name: string): SpecimenCard => ({
  id,
  name,
  speciesId: "a1",
  marker: null,
  speciesName: "Bogenhanf",
  status: "plant",
  location: null,
  lightZone: null,
  lightZoneSource: null,
  lightNeedUnknown: false,
  caughtAt: "2026-09-01",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  provenance: null,
  moreTreatments: 0,
});
const entry = (extra: Partial<ArchivedEntry> = {}): ArchivedEntry => ({
  id: "e9",
  name: "Alter Ficus",
  speciesName: "Birkenfeige",
  caughtAt: "2026-01-05",
  archivedAt: "2026-10-02",
  archivedReason: "eingegangen",
  ...extra,
});

/** The reads of the page: the stored photo of a plant (one byte is enough for the object URL), the places, the archive and the cards. */
function answerRead(url: URL, archived: ArchivedEntry[], cards: SpecimenCard[]) {
  const path = url.pathname;
  if (path.endsWith("/photo")) return new Response(new Uint8Array([1]), { status: 200 });
  if (path === "/locations") return response(200, { locations: [] });
  if (path === "/specimens/archived") return response(200, { archived });
  if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
  return answerCardRead(url, cards) ?? response(404, {});
}

type Post = { path: string; body: Record<string, unknown>; key: string | undefined };
function fakeServer(
  opts: {
    archivedError?: Response;
    /** Refuses the restore only: the archive itself works (the undo of the archive row). */
    restoreError?: Response;
    /** Refuses the archive only: the restore works (the undo of a restore from the archive). */
    archiveError?: Response;
    startArchived?: ArchivedEntry[];
    /** Only these plants exist (the archive of the last plant leaves an empty list). */
    only?: string[];
    /** The archive answers when this promise resolves: a second tap meets a write that still runs. */
    archiveAfter?: Promise<void>;
  } = {},
) {
  const cards = [card("e1", "Bogenhanf"), card("e2", "Bogenhanf – rot")].filter(
    (c) => opts.only === undefined || opts.only.includes(c.id),
  );
  const away = new Map<string, SpecimenCard>();
  const archived = [...(opts.startArchived ?? [])];
  /** The archive entries that a restore took out: an archive of the same plant puts the entry back, as the server does. */
  const wasArchived = new Map<string, ArchivedEntry>();
  const posts: Post[] = [];
  /** The archive takes the card out of the cards and into the archive; the restore puts it back. */
  const change = (path: string, body: Record<string, unknown>) => {
    const id = path.split("/")[2] ?? "";
    if (path.endsWith("/archive-reason")) {
      // The reason of an archived plant, set later: an empty reason clears it, as the server stores none (US-BES-07, issue 1977).
      const at = archived.findIndex((a) => a.id === id);
      const found = archived[at];
      if (found) archived[at] = { ...found, archivedReason: String(body["reason"] ?? "") };
      return;
    }
    if (path.endsWith("/archive")) {
      const at = cards.findIndex((k) => k.id === id);
      const [gone] = at < 0 ? [] : cards.splice(at, 1);
      if (gone) away.set(id, gone);
      archived.push(
        entry({
          ...wasArchived.get(id),
          id,
          name: gone?.name ?? wasArchived.get(id)?.name ?? "",
          archivedReason: String(body["reason"] ?? ""),
        }),
      );
      return;
    }
    const left = archived.find((a) => a.id === id);
    if (left) wasArchived.set(id, left);
    archived.splice(0, archived.length, ...archived.filter((a) => a.id !== id));
    const back = away.get(id);
    if (back) cards.push(back);
  };
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push({
        path,
        body,
        key: (init.headers as Record<string, string>)["Idempotency-Key"],
      });
      const failure = path.endsWith("/restore")
        ? (opts.restoreError ?? opts.archivedError)
        : path.endsWith("/archive")
          ? (opts.archiveError ?? opts.archivedError)
          : opts.archivedError;
      if (failure) return failure.clone();
      if (path.endsWith("/archive")) await opts.archiveAfter;
      if (path.endsWith("/catch-date")) {
        // The server stores the date on the archived plant too, so the archive shows it after the reload (US-BES-11).
        const at = archived.findIndex((a) => a.id === path.split("/")[2]);
        const found = archived[at];
        if (found) archived[at] = { ...found, caughtAt: String(body["catchDate"]) };
        return response(200, { caughtAt: body["catchDate"] });
      }
      change(path, body);
      return response(200, {});
    }
    return answerRead(new URL(String(url)), archived, cards);
  });
  vi.stubGlobal("fetch", fetchFn);
  return { fetchFn, posts };
}
/**
 * The entry to the archive for a render of the page without the area: in the app the menu "Ansicht" of the bar opens the
 * page (SG-HEAD-05, US-BES-07), and this button stands in for that menu entry (`openArchive` finds it by its name).
 */
function ArchiveBench() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(ARCHIVE_PATH, { state: pushedState() })}>
      Archiv
    </button>
  );
}
// The result of a write is said to the shared live region of the app shell (US-QS-32); no write shows a toast (SG-FEED-01).
const page = (entry = "/") => (
  <AnnouncerProvider>
    <MemoryRouter initialEntries={[entry]}>
      <ArchiveBench />
      <CollectionPage api="http://api" token={async () => "tok"} onSpeciesChoose={vi.fn()} />
    </MemoryRouter>
  </AnnouncerProvider>
);

/** The address of the render and a button for system Back, so a test reads where the page of a plant returned to and how deep. */
function Where() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <span data-testid="address">{`${pathname}${search}`}</span>
      <button type="button" onClick={() => void navigate(-1)}>
        Browser zurück
      </button>
    </>
  );
}
/** The page with a history the test names: the entries below the current one are what the page of a plant was opened from. */
const pageIn = (entries: InitialEntry[]) => (
  <AnnouncerProvider>
    <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
      <Where />
      <CollectionPage api="http://api" token={async () => "tok"} onSpeciesChoose={vi.fn()} />
    </MemoryRouter>
  </AnnouncerProvider>
);
const address = () => screen.getByTestId("address").textContent;
/** The text of an element with the no-break spaces of the row's meta line read as spaces. */
const plain = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\u00a0/g, " ");

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-BES-07 client of the archive API", () => {
  it("loads the archive with bearer token", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, { archived: [entry()] }));
    expect(await loadArchived("http://api", "tok", fetchFn)).toMatchObject({
      ok: true,
      value: [{ id: "e9" }],
    });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toBe("http://api/specimens/archived");
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe("Bearer tok");
  });

  it("archives with reason, time zone of the device and replay-protection key", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, {}));
    await archiveSpecimen(
      "http://api",
      "tok",
      { id: "e1", reason: "verkauft" },
      { fetchFn: fetchFn, key: "test-key" },
    );
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toBe("http://api/specimens/e1/archive");
    expect(JSON.parse(String(init?.body))).toEqual({
      reason: "verkauft",
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    expect((init?.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
  });

  it("US-BES-07 · #1977 sets the reason later on the reason route with bearer token and replay-protection key; the empty reason is null", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, {}));
    await setArchivedReason(
      "http://api",
      "tok",
      { id: "e1", reason: "verkauft" },
      { fetchFn, key: "key-1" },
    );
    await setArchivedReason(
      "http://api",
      "tok",
      { id: "e1", reason: null },
      { fetchFn, key: "key-2" },
    );
    const [first, second] = fetchFn.mock.calls;
    expect(String(first?.[0])).toBe("http://api/specimens/e1/archive-reason");
    expect(first?.[1]?.method).toBe("POST");
    expect(JSON.parse(String(first?.[1]?.body))).toEqual({ reason: "verkauft" });
    expect((first?.[1]?.headers as Record<string, string>)["Authorization"]).toBe("Bearer tok");
    expect((first?.[1]?.headers as Record<string, string>)["Idempotency-Key"]).toBe("key-1");
    expect(JSON.parse(String(second?.[1]?.body))).toEqual({ reason: null });
  });

  it("a server error stays an error with code (P-10)", async () => {
    const error = { code: "specimen.already_archived", text: "Schon archiviert." };
    const fetchFn = vi.fn<typeof fetch>(async () => response(409, { error }));
    expect(
      await restoreSpecimen("http://api", "tok", "e1", { fetchFn: fetchFn, key: "test-key" }),
    ).toMatchObject({
      ok: false,
      error: { code: "specimen.already_archived" },
    });
  });
});

/** What the assertive live region of a toast says: nothing, because no write shows a toast (SG-FEED-01). */
const toastText = () => document.querySelector('[aria-live="assertive"]')?.textContent ?? "";
const refused = (code: string, text: string, status = 409) =>
  new Response(JSON.stringify({ error: { code, text } }), { status });
/** The list row of a plant by its name; the row of `Bogenhanf – rot` is not the row of `Bogenhanf`. */
const inList = (name: string) =>
  screen.queryByRole("link", {
    name: (accessible) =>
      accessible === name ||
      (accessible.startsWith(`${name} `) && !accessible.startsWith(`${name} –`)),
  });
/** One tap on the menu entry on the page of the plant; nothing waits for what follows. */
const tapArchive = async () =>
  userEvent.click(await findCardButton("Pflanze archivieren: Bogenhanf"));
/** The undo row of the archived plant in its place in the list: `„Name“ archiviert · Rückgängig`. */
const undoButton = () => screen.findByRole("button", { name: /^Rückgängig/ });
/** The archive of a plant that works: the tap, and then the page is left for the list (issue 1977). */
const archiveBogenhanf = async () => {
  await tapArchive();
  await waitFor(() =>
    expect(screen.queryByRole("heading", { level: 1, name: "Bogenhanf" })).toBeNull(),
  );
};

describe("US-BES-07 · #1977 one tap archives from the Mehr menu of the plant's page, with its undo in the plant's place (issue 2436, SG-FEED-03)", () => {
  it('US-BES-07 "Pflanze archivieren" archives at once with no reason: no form, no question', async () => {
    const { posts } = fakeServer();
    render(page());
    await archiveBogenhanf();
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({ path: "/specimens/e1/archive" });
    // The keeper gave no reason, so none is sent: the archive row shows no reason (P-08).
    expect(posts[0]?.body).not.toHaveProperty("reason");
    expect(posts[0]?.key).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Pflanze archivieren" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Pflanze archivieren" })).toBeNull();
    expect(screen.queryByText(/Eingabe verwerfen|Wirklich|Grund/)).toBeNull();
  });

  it("US-BES-07 · US-QS-32 the page returns to the list and the plant's row stays as „Name“ archiviert · Rückgängig, said once to the live region (SG-FEED-01, SG-FEED-04)", async () => {
    fakeServer();
    render(page());
    await archiveBogenhanf();
    // The row says it in its place and the shared live region says it once (two places of text, one result).
    expect(await screen.findByText("„Bogenhanf“ archiviert", { selector: "span" })).toBeTruthy();
    expect(await undoButton()).toBeTruthy();
    await waitFor(() =>
      expect(document.querySelector('[aria-live="polite"]')?.textContent).toContain(
        "„Bogenhanf“ archiviert",
      ),
    );
    // No toast shows it: nothing is a status of its own besides the shared live region.
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("link", { name: /^Bogenhanf – rot(\s|$)/ })).toBeTruthy();
    expect(inList("Bogenhanf")).toBeNull();
    expect(screen.queryByText(/konnte nicht geladen werden/)).toBeNull();
  });

  it('US-BES-07 "Rückgängig" runs the restore operation and the plant is back in the list (P-03)', async () => {
    const { posts } = fakeServer();
    render(page());
    await archiveBogenhanf();
    await userEvent.click(await undoButton());
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toMatchObject({ path: "/specimens/e1/restore" });
    expect(posts[1]?.key).toBeTruthy();
    expect(await screen.findByRole("link", { name: /^Bogenhanf(\s(?!–)|$)/ })).toBeTruthy();
    // Taking the action takes the row away, so the undo cannot run twice.
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull());
  });

  it("US-BES-07 the plant archives again after an undo: a second archive is a fresh write with its own key", async () => {
    const { posts } = fakeServer();
    render(page());
    await archiveBogenhanf();
    await userEvent.click(await undoButton());
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    await archiveBogenhanf();
    await vi.waitFor(() => expect(posts).toHaveLength(3));
    expect(posts.map((p) => p.path)).toEqual([
      "/specimens/e1/archive",
      "/specimens/e1/restore",
      "/specimens/e1/archive",
    ]);
    expect(new Set(posts.map((p) => p.key)).size).toBe(3);
  });

  it("US-BES-07 the undo stays 8 s (UNDO_MS), then the row is gone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fakeServer();
      render(page());
      await userEvent
        .setup({ advanceTimers: vi.advanceTimersByTime })
        .click(await findCardButton("Pflanze archivieren: Bogenhanf"));
      await undoButton();
      await act(async () => void vi.advanceTimersByTime(7_000));
      expect(screen.queryByRole("button", { name: /^Rückgängig/ })).not.toBeNull();
      await act(async () => void vi.advanceTimersByTime(1_500));
      expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('US-BES-07 "Rückgängig" is reachable and usable with the keyboard', async () => {
    const { posts } = fakeServer();
    render(page());
    await archiveBogenhanf();
    const undo = await undoButton();
    expect(undo.tabIndex).toBeGreaterThanOrEqual(0);
    undo.focus();
    expect(document.activeElement).toBe(undo);
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(posts.at(-1)?.path).toBe("/specimens/e1/restore"));
  });

  it("US-BES-07 · P-10 a refused archive writes nothing, the page stays and shows the German text of its code as an alert", async () => {
    fakeServer({
      archivedError: refused("specimen.already_archived", "Diese Pflanze ist schon archiviert."),
    });
    render(page());
    await tapArchive();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("schon archiviert");
    // No undo row; the plant and its page stay, so the keeper can try again.
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
    expect(await plantPage("Bogenhanf")).toBeTruthy();
  });

  it("US-BES-07 · US-QS-32 a refused undo shows the German text of its code as an alert at the row, which keeps its undo (P-10, SG-FEED-01)", async () => {
    fakeServer({ restoreError: refused("specimen.not_archived", "Nicht archiviert.") });
    render(page());
    await archiveBogenhanf();
    await userEvent.click(await undoButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("ist nicht archiviert");
    // No toast: the alert stands in the row of the plant, under "„Bogenhanf“ archiviert · Rückgängig".
    expect(toastText()).toBe("");
    const row = alert.closest("li");
    expect(row?.textContent).toContain("„Bogenhanf“ archiviert");
    expect(within(row as HTMLElement).getByRole("button", { name: /^Rückgängig/ })).toBeTruthy();
  });

  it("US-BES-07 an old address ?form=archive-plant opens the list like an unknown form: no form, no error", async () => {
    fakeServer();
    expect(FORM_KINDS).not.toContain("archive-plant");
    expect(formOf("?form=archive-plant&plant=e1")).toBeNull();
    render(page("/?form=archive-plant&plant=e1"));
    expect(await screen.findByRole("link", { name: /^Bogenhanf – rot(\s|$)/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Pflanze archivieren" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

const LIST = "/collection?view=plants";
const PLANT = { pathname: "/collection/plant/e1", state: pushedState() };

describe("US-BES-07 · US-QS-32 · P-10 · #1977 the undo of an archive is reachable wherever the page of the plant was opened from", () => {
  it("US-BES-07 · P-10 a page opened from a place that holds no list (the phases, a link) returns to the list, which holds the undo row", async () => {
    fakeServer();
    // The entry below is another page of the app: one step back would land where no row can show the undo.
    render(pageIn(["/collection?view=plants&group=phase", PLANT]));
    await plantPage("Bogenhanf");
    await tapArchive();
    expect(await undoButton()).toBeTruthy();
    expect(address()).toBe(LIST);
  });

  it("US-BES-07 · P-10 a direct link (nothing of the app below) returns to the list with the undo row, the plant first because the loaded rows hold no place for it", async () => {
    fakeServer({ only: ["e1", "e2"] });
    render(pageIn([{ pathname: "/collection/plant/e1" }]));
    await plantPage("Bogenhanf");
    await tapArchive();
    expect(await undoButton()).toBeTruthy();
    expect(address()).toBe(LIST);
    expect(screen.getByText("„Bogenhanf“ archiviert", { selector: "span" })).toBeTruthy();
  });

  it("US-BES-07 a page opened from a row of the list goes back one entry: the list as it was, no second entry of it", async () => {
    fakeServer();
    render(pageIn(["/start", LIST]));
    await archiveBogenhanf();
    expect(await undoButton()).toBeTruthy();
    expect(address()).toBe(LIST);
    // The tile pushed the page, so the archive popped it: system Back now leaves the list, not a copy of it.
    await userEvent.click(screen.getByRole("button", { name: "Browser zurück" }));
    expect(address()).toBe("/start");
  });

  it("US-BES-07 · SG-SHAPE-07 the undo row has the inset and the 44 px of a list row, so its text stays clear of the corners (first, middle or alone)", async () => {
    fakeServer();
    render(pageIn(["/start", LIST]));
    await archiveBogenhanf();
    const row = (await undoButton()).closest("[role=gridcell]")?.firstElementChild as HTMLElement;
    expect(row.className.split(" ")).toEqual(
      expect.arrayContaining(["flex", "min-h-11", "items-center", "px-4", "py-3"]),
    );
    // The row of the undo is the only content of its item, as the row of a plant is.
    expect(row.parentElement?.children).toHaveLength(1);
  });

  it("US-BES-07 · P-10 the archive of the last plant leaves the undo row, not the empty state, for the 8 s", async () => {
    fakeServer({ only: ["e1"] });
    render(pageIn([LIST]));
    await archiveBogenhanf();
    expect(await undoButton()).toBeTruthy();
    expect(screen.queryByText(/keine Pflanze/)).toBeNull();
  });

  it("US-BES-07 a second tap while the write runs sends no second write and leaves the page once", async () => {
    let finish: () => void = () => undefined;
    const { posts } = fakeServer({ archiveAfter: new Promise<void>((done) => (finish = done)) });
    render(pageIn(["/start", LIST]));
    await tapArchive();
    // The page is still there while the write runs; the keeper taps again.
    await tapArchive();
    expect(posts.filter((p) => p.path.endsWith("/archive"))).toHaveLength(1);
    finish();
    expect(await undoButton()).toBeTruthy();
    // One step back from the page, not two: the list, not the entry below it.
    expect(address()).toBe(LIST);
  });
});

/** The row of an archived plant on the archive page, by the name of its plant: the row's link is named by its title and its meta line. */
const archiveRow = async (name: string) => {
  const view = await screen.findByRole("region", { name: "Archiv" });
  return within(view).findByRole("link", {
    name: (accessible) => accessible === name || accessible.startsWith(`${name} `),
  });
};
/** The page of an archived plant, opened from its row on the archive page (US-QS-32, F-0128, owner answer Q-85). */
const openArchivedPage = async (name = "Alter Ficus"): Promise<HTMLElement> => {
  await openArchive();
  await userEvent.click(await archiveRow(name));
  return plantPage(name);
};
/** The rarer action of the page of an archived plant: "Fangdatum ändern" in the menu "Mehr" (owner answer Q-85). */
const openCatchDate = async () => {
  await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: "Fangdatum ändern" }));
};
const restoreButton = () => screen.findByRole("button", { name: "Pflanze wiederherstellen" });
/** The select "Grund angeben" on the page of an archived plant. */
const reasonControl = async () =>
  (await screen.findByRole("combobox", { name: "Grund angeben" })) as HTMLSelectElement;
const liveText = () => document.querySelector('[aria-live="polite"]')?.textContent ?? "";

describe("US-BES-07 archive and restore", () => {
  it("shows archived specimens with species, date and reason; without archive the section does not exist", async () => {
    fakeServer();
    render(page());
    await screen.findByText("Bogenhanf – rot");
    expect(screen.queryByRole("heading", { name: "Archiv" })).toBeNull();
    cleanup();
    fakeServer({ startArchived: [entry()] });
    render(page());
    await openArchive();
    const archived = await screen.findByRole("region", { name: "Archiv" });
    expect(archived.textContent).toContain("Alter Ficus");
    expect(plain(archived)).toContain("Birkenfeige · archiviert am 02.10.2026");
    expect(archived.textContent).toContain("Grund: eingegangen");
  });

  it("US-BES-07 · P-09 · P-10 an empty archive says how a plant gets there and leads back to the Sammlung (issue 1855)", async () => {
    fakeServer();
    render(page());
    await screen.findByText("Bogenhanf – rot");
    await openArchive();
    const view = await screen.findByRole("region", { name: "Archiv" });
    expect(within(view).getByText("Das Archiv ist leer")).toBeTruthy();
    expect(within(view).getByText(/auf ihrer Seite unter „Mehr“/)).toBeTruthy();
    expect(within(view).getByRole("link", { name: "Zur Sammlung" })).toBeTruthy();
    expect(within(view).queryByRole("list")).toBeNull();
  });

  it("US-QS-32 · F-0128 an archived plant is one flat row (thumbnail, name, one meta line), not a headed card with four fact lines", async () => {
    fakeServer({ startArchived: [entry()] });
    render(page());
    await openArchive();
    const archived = await screen.findByRole("region", { name: "Archiv" });
    // The name is a row title, no h3 of a card; no line repeats a fact of the meta line ("Art:", "Fangdatum:").
    expect(within(archived).queryByRole("heading", { level: 3 })).toBeNull();
    expect(archived.textContent).not.toContain("Art: ");
    expect(archived.textContent).not.toContain("Fangdatum: ");
    const rows = archived.querySelectorAll("[data-object-row]");
    expect(rows).toHaveLength(1);
    // The row has the thumbnail box (the drawn placeholder) before the name.
    expect(rows[0]?.querySelector("svg, img")).not.toBeNull();
    // The species stands once.
    expect(archived.textContent?.split("Birkenfeige")).toHaveLength(2);
  });

  it("US-QS-32 · F-0128 · SG-LIST-03 the row is one link to the page of the plant with the chevron as its one trailing element: no button, no select", async () => {
    fakeServer({ startArchived: [entry()] });
    render(page());
    await openArchive();
    const archived = await screen.findByRole("region", { name: "Archiv" });
    const row = archived.querySelector("[data-object-row]") as HTMLElement;
    const link = within(row).getByRole("link");
    expect(link.getAttribute("href")).toBe("/collection/plant/e9");
    expect(link.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    // No action beside the row, no control below it: "Fangdatum ändern", "Wiederherstellen" and "Grund angeben" are on the page.
    // The one button of the page is the chevron of its header, outside the list.
    expect(within(row.closest("ul") as HTMLElement).queryAllByRole("button")).toHaveLength(0);
    expect(within(archived).queryByRole("combobox")).toBeNull();
    expect(within(archived).queryByText(/Fangdatum ändern|Wiederherstellen/)).toBeNull();
  });

  it("US-QS-32 · F-0128 a plant with its own name shows that name as the title and the species in the meta line, once (owner answer Q-68)", async () => {
    fakeServer({
      startArchived: [
        entry({ name: "Birkenfeige – Schlafzimmerecke", archivedReason: "" }),
        entry({ id: "e8", name: "Gummibaum", speciesName: null, archivedReason: "" }),
      ],
    });
    render(page());
    await openArchive();
    const archived = await screen.findByRole("region", { name: "Archiv" });
    const [own, unnamed] = Array.from(archived.querySelectorAll("[data-object-row]"));
    expect(own?.textContent).toContain("Schlafzimmerecke");
    expect(own?.textContent).not.toContain("Birkenfeige – ");
    expect(plain(own)).toContain("Birkenfeige · archiviert am 02.10.2026");
    // A plant whose species is unknown keeps its name and does not invent a species (P-08).
    expect(unnamed?.textContent).toContain("Gummibaum");
    expect(plain(unnamed)).toContain("Art unbekannt · archiviert am 02.10.2026");
  });

  it("US-QS-32 · F-0128 a plant without an own name shows its species once, as the title: the meta line and the page do not repeat it (owner answer Q-68)", async () => {
    fakeServer({
      startArchived: [
        entry({ name: "Birkenfeige", speciesName: "Birkenfeige", archivedReason: "" }),
      ],
    });
    render(page());
    await openArchive();
    const archived = await screen.findByRole("region", { name: "Archiv" });
    const row = archived.querySelector("[data-object-row]");
    expect(row?.textContent?.match(/Birkenfeige/g)).toHaveLength(1);
    expect(plain(row)).toContain("archiviert am 02.10.2026 · Grund unbekannt");
    await userEvent.click(await archiveRow("Birkenfeige"));
    const view = await plantPage("Birkenfeige");
    expect(Array.from(view.querySelectorAll("p")).map((p) => p.textContent)).not.toContain(
      "Birkenfeige",
    );
    expect(plain(view)).toContain("Archiviert am 02.10.2026");
  });

  it('US-BES-07 · #1977 · US-QS-32 an entry archived in one tap has no reason: the row says "Grund unbekannt" and invents none (P-08)', async () => {
    fakeServer({ startArchived: [entry({ archivedReason: "" })] });
    render(page());
    await openArchive();
    const archived = await screen.findByRole("region", { name: "Archiv" });
    expect(plain(archived)).toContain("archiviert am 02.10.2026 · Grund unbekannt");
    expect(archived.textContent).not.toContain("Grund: ");
    // The control on the page starts empty: it names no reason the keeper did not give.
    await userEvent.click(await archiveRow("Alter Ficus"));
    const page_ = await plantPage("Alter Ficus");
    expect(plain(page_)).toContain("Grund unbekannt");
    expect((await reasonControl()).value).toBe("");
  });

  it("US-BES-07 · #1977 · US-QS-32 an entry whose reason is only blanks reads as no reason either (P-08)", async () => {
    fakeServer({ startArchived: [entry({ archivedReason: "   " })] });
    render(page());
    const view = await openArchivedPage();
    expect(plain(view)).toContain("Grund unbekannt");
    expect(view.textContent).not.toContain("Grund: ");
    expect((await reasonControl()).value).toBe("");
  });

  it("US-BES-11 · US-QS-32 the page of an archived plant offers the catch date correction in Mehr; it posts the new date, says what changed (P-09) and returns to the page", async () => {
    const { posts } = fakeServer({ startArchived: [entry()] });
    render(page());
    await openArchivedPage();
    await openCatchDate();
    const field = (await screen.findByLabelText("Fangdatum", {
      selector: "input",
    })) as HTMLInputElement;
    expect(field.value).toBe("05.01.2026");
    fireEvent.change(field, { target: { value: "2025-12-24" } });
    await userEvent.click(screen.getByRole("button", { name: "Fangdatum sichern" }));
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.path).toBe("/specimens/e9/catch-date");
    expect(posts[0]?.body["catchDate"]).toBe("2025-12-24");
    expect(await screen.findByText(/Das Fangdatum von „Alter Ficus“ ist jetzt/)).toBeTruthy();
    // The save returns to the page the form was opened from, which shows the new date (F-0129).
    const view = await plantPage("Alter Ficus");
    await waitFor(() => expect(plain(view)).toContain("Fangdatum: 24.12.2025"));
  });

  it("US-QS-32 · F-0129 Abbrechen of the catch date form returns to the page of the archived plant, with no write", async () => {
    const { posts } = fakeServer({ startArchived: [entry()] });
    render(page());
    await openArchivedPage();
    await openCatchDate();
    await userEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    expect(await plantPage("Alter Ficus")).toBeTruthy();
    expect(screen.queryByLabelText("Fangdatum")).toBeNull();
    expect(posts).toHaveLength(0);
  });

  it("US-BES-11 a refused date after the archiving stays in the form with the error text (P-10)", async () => {
    fakeServer({
      startArchived: [entry()],
      archivedError: new Response(
        JSON.stringify({
          error: {
            code: "specimen.caught_after_archived",
            text: "Das Fangdatum liegt nach dem Archivierungsdatum.",
            details: [{ field: "catchDate", code: "specimen.caught_after_archived" }],
          },
        }),
        { status: 422 },
      ),
    });
    render(page());
    await openArchivedPage();
    await openCatchDate();
    await userEvent.click(await screen.findByRole("button", { name: "Fangdatum sichern" }));
    expect(await screen.findByText(/nach dem Tag, an dem die Pflanze archiviert/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fangdatum sichern" })).toBeTruthy();
  });

  it("US-BES-07 restoring sends the request (P-03)", async () => {
    const { posts } = fakeServer({ startArchived: [entry({ id: "e1", name: "Bogenhanf" })] });
    render(page());
    await openArchivedPage("Bogenhanf");
    await userEvent.click(await restoreButton());
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.path).toBe("/specimens/e1/restore");
    expect(posts[0]?.key).toBeTruthy();
  });
});

describe("US-QS-32 · F-0128 · SG-NAV-04 the row opens the page of the archived plant, read-only, with its one action in place", () => {
  it("US-QS-32 · Q-85 the page has the own name as its one h1, the species, the archive date, the reason and the catch date, and no tab of an active plant", async () => {
    fakeServer({ startArchived: [entry({ name: "Birkenfeige – Schlafzimmerecke" })] });
    render(page());
    const view = await openArchivedPage("Schlafzimmerecke");
    expect(within(view).getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(plain(view)).toContain("Birkenfeige");
    expect(plain(view)).toContain("Archiviert am 02.10.2026");
    expect(plain(view)).toContain("Grund: eingegangen");
    expect(plain(view)).toContain("Fangdatum: 05.01.2026");
    expect(within(view).queryByRole("tab")).toBeNull();
    expect(within(view).queryByRole("button", { name: /Messen|Gießen|Foto/ })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Pflanze archivieren" })).toBeNull();
  });

  it("US-QS-32 · P-08 a plant with no catch date and no species says so and invents none", async () => {
    fakeServer({ startArchived: [entry({ caughtAt: null, speciesName: null })] });
    render(page());
    const view = await openArchivedPage();
    expect(plain(view)).toContain("Art unbekannt");
    expect(plain(view)).toContain("Fangdatum: unbekannt");
  });

  it("US-QS-32 · SG-BTN-01 'Pflanze wiederherstellen' is the one tinted action of the page; the catch date is under Mehr, the reason is a select", async () => {
    fakeServer({ startArchived: [entry()] });
    render(page());
    const view = await openArchivedPage();
    const restore = await restoreButton();
    expect(restore.className).toContain("bg-accent");
    // Nothing else on the page is a button of its own besides the menu "Mehr" and, opened from the list, its two plain
    // steps to the neighbours (US-QS-34).
    const names = within(view)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names.sort()).toEqual(
      [
        "Mehr",
        "Nächste Pflanze",
        "Pflanze wiederherstellen",
        "Vorherige Pflanze",
        "Zurück zum Archiv",
      ].sort(),
    );
    expect(within(view).getByRole("combobox", { name: "Grund angeben" })).toBeTruthy();
  });

  it("US-QS-32 · SG-NAV-05 the chevron and system Back return to the archive page, which shows its row again", async () => {
    fakeServer({ startArchived: [entry()] });
    render(page());
    const view = await openArchivedPage();
    await userEvent.click(within(view).getByRole("button", { name: "Zurück zum Archiv" }));
    expect(await screen.findByRole("region", { name: "Archiv" })).toBeTruthy();
    expect(await archiveRow("Alter Ficus")).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "Alter Ficus" })).toBeNull();
  });

  it("US-QS-32 · SG-NAV-09 a direct link to the page of an archived plant shows it, reads no active card and its chevron leads to the archive page", async () => {
    const { fetchFn } = fakeServer({ startArchived: [entry()] });
    render(pageIn(["/collection/plant/e9"]));
    const view = await plantPage("Alter Ficus");
    expect(plain(view)).toContain("Archiviert am 02.10.2026");
    expect(screen.queryByText("Diese Pflanze gibt es nicht in deiner Sammlung")).toBeNull();
    expect(fetchFn.mock.calls.some(([url]) => String(url).includes("/specimens/e9"))).toBe(false);
    await userEvent.click(within(view).getByRole("button", { name: "Zurück zum Archiv" }));
    await waitFor(() => expect(address()).toBe("/collection/archive"));
    expect(await screen.findByRole("region", { name: "Archiv" })).toBeTruthy();
  });

  it("US-QS-32 · P-10 an address of a plant that is neither active nor archived still says it is not there, with no archive page", async () => {
    fakeServer({ startArchived: [entry()] });
    render(pageIn(["/collection/plant/zz"]));
    // The read of its card answers 404 and the page says so, as for any plant that is not there (SG-NAV-09).
    expect(await screen.findByText("Diese Pflanze gibt es nicht in deiner Sammlung")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pflanze wiederherstellen" })).toBeNull();
  });
});

const archivedBogenhanf = (extra: Parameters<typeof fakeServer>[0] = {}) =>
  fakeServer({ only: ["e2"], startArchived: [entry({ id: "e1", name: "Bogenhanf" })], ...extra });
/** Restores the plant on its page: the page leaves for the archive page, where the undo row stands. */
const tapRestore = async () => {
  await openArchivedPage("Bogenhanf");
  await userEvent.click(await restoreButton());
};
const restoreUndo = () => screen.findByRole("button", { name: "Rückgängig: Bogenhanf" });

describe("US-QS-32 · SG-FEED-01 · SG-FEED-03 a restore from the page of an archived plant leaves an undo row in the archive, no toast", () => {
  it("US-QS-32 the page returns to the archive, where the row stays as „Name“ wiederhergestellt · Rückgängig, said once to the live region", async () => {
    archivedBogenhanf();
    render(page());
    await tapRestore();
    const view = await screen.findByRole("region", { name: "Archiv" });
    // The archive page shows again and the row says the result in its place: no toast, no plant page left behind.
    expect(await within(view).findByText("„Bogenhanf“ wiederhergestellt")).toBeTruthy();
    expect(await restoreUndo()).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "Bogenhanf" })).toBeNull();
    await waitFor(() =>
      expect(document.querySelector('[aria-live="polite"]')?.textContent).toContain(
        "„Bogenhanf“ ist wiederhergestellt und steht wieder in der Sammlung.",
      ),
    );
    expect(toastText()).toBe("");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("US-QS-32 · US-QS-09 after the restore the focus stands on the archive page, not on the page that left", async () => {
    archivedBogenhanf();
    render(
      <AnnouncerProvider>
        <MemoryRouter initialEntries={["/"]}>
          <RouteFocus titleOf={viewTitle} />
          <ArchiveBench />
          <main>
            <CollectionPage api="http://api" token={async () => "tok"} onSpeciesChoose={vi.fn()} />
          </main>
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    await tapRestore();
    const view = await screen.findByRole("region", { name: "Archiv" });
    await restoreUndo();
    await waitFor(() => expect(view.contains(document.activeElement)).toBe(true));
  });

  it("US-QS-32 a page that was opened by a direct link leaves for the archive in place of itself, where the undo row stands", async () => {
    archivedBogenhanf();
    render(pageIn(["/collection/plant/e1"]));
    await userEvent.click(await restoreButton());
    expect(await restoreUndo()).toBeTruthy();
    expect(address()).toBe("/collection/archive");
    // The page is replaced, not kept below: one step back leaves the archive, never returns to the restored plant's page.
    expect(screen.queryByRole("heading", { level: 1, name: "Bogenhanf" })).toBeNull();
  });

  it('US-QS-32 "Rückgängig" archives the plant again through the archive operation (P-03) and the entry is back in the archive', async () => {
    const { posts } = archivedBogenhanf();
    render(page());
    await tapRestore();
    await userEvent.click(await restoreUndo());
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toMatchObject({ path: "/specimens/e1/archive" });
    expect(posts[1]?.key).toBeTruthy();
    expect(await archiveRow("Bogenhanf")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });

  it("US-QS-32 the reason the keeper gave stays when the restore is taken back", async () => {
    const { posts } = fakeServer({
      only: ["e2"],
      startArchived: [entry({ id: "e1", name: "Bogenhanf", archivedReason: "eingegangen" })],
    });
    render(page());
    await tapRestore();
    await userEvent.click(await restoreUndo());
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]?.body["reason"]).toBe("eingegangen");
  });

  it("US-QS-32 the undo row stays 8 s (UNDO_MS), then the plant is gone from the archive", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      archivedBogenhanf();
      render(page());
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await user.click(await screen.findByRole("button", { name: "Archiv" }));
      await user.click(await archiveRow("Bogenhanf"));
      await user.click(await restoreButton());
      await restoreUndo();
      await act(async () => void vi.advanceTimersByTime(7_000));
      expect(screen.queryByRole("button", { name: /^Rückgängig/ })).not.toBeNull();
      await act(async () => void vi.advanceTimersByTime(1_500));
      expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
      expect(screen.queryByText("„Bogenhanf“ wiederhergestellt")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("US-QS-32 · P-10 a refused restore is an alert on the page with the text of its code; the page and its button stay", async () => {
    archivedBogenhanf({ restoreError: refused("specimen.not_archived", "Nicht archiviert.") });
    render(page());
    await tapRestore();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("ist nicht archiviert");
    expect(toastText()).toBe("");
    const view = await plantPage("Bogenhanf");
    expect(view.contains(alert)).toBe(true);
    expect(within(view).getByRole("button", { name: "Pflanze wiederherstellen" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });

  it("US-QS-32 · P-10 the next restore tap clears the old refusal of the page", async () => {
    const server: Parameters<typeof fakeServer>[0] = {
      only: ["e2"],
      startArchived: [entry({ id: "e1", name: "Bogenhanf" })],
      restoreError: refused("specimen.not_archived", "Nicht archiviert."),
    };
    fakeServer(server);
    render(page());
    await tapRestore();
    await screen.findByRole("alert");
    // The server accepts the next try: the page leaves and the archive shows the result.
    delete server.restoreError;
    await userEvent.click(await restoreButton());
    expect(await screen.findByText("„Bogenhanf“ wiederhergestellt")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-QS-32 · P-10 a refused undo of the restore is an alert at the held row, which keeps its undo", async () => {
    archivedBogenhanf({ archiveError: refused("specimen.already_archived", "Schon archiviert.") });
    render(page());
    await tapRestore();
    await userEvent.click(await restoreUndo());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("schon archiviert");
    expect(toastText()).toBe("");
    expect(
      within(alert.closest("li") as HTMLElement).getByRole("button", { name: /^Rückgängig/ }),
    ).toBeTruthy();
  });

  it("US-QS-32 the last plant of the archive restored: the row stays for 8 s, the empty state does not replace it (P-10)", async () => {
    archivedBogenhanf();
    render(page());
    await tapRestore();
    expect(await restoreUndo()).toBeTruthy();
    expect(screen.queryByText("Das Archiv ist leer")).toBeNull();
  });
});

describe("US-BES-07 · #1977 the reason of an archived plant is set later with „Grund angeben“ on its page (P-08)", () => {
  it('US-BES-07 the page offers "Grund angeben" with the placeholder first and the six reasons, "anderer Grund" last', async () => {
    fakeServer({ startArchived: [entry({ archivedReason: "" })] });
    render(page());
    await openArchivedPage();
    const control = await reasonControl();
    expect(Array.from(control.options).map((o) => o.textContent)).toEqual([
      "Grund wählen (optional)",
      "eingegangen",
      "abgegeben",
      "getauscht",
      "verschenkt",
      "verkauft",
      "anderer Grund",
    ]);
    expect(control.value).toBe("");
  });

  it("US-BES-07 · SG-FEED-04 a chosen reason is saved at once, the page shows it and the live region says it once, no toast", async () => {
    const { posts } = fakeServer({ startArchived: [entry({ archivedReason: "" })] });
    render(page());
    const view = await openArchivedPage();
    await userEvent.selectOptions(await reasonControl(), "verkauft");
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({
      path: "/specimens/e9/archive-reason",
      body: { reason: "verkauft" },
    });
    expect(posts[0]?.key).toBeTruthy();
    await waitFor(() => expect(plain(view)).toContain("Grund: verkauft"));
    expect(plain(view)).not.toContain("Grund unbekannt");
    expect((await reasonControl()).value).toBe("verkauft");
    await waitFor(() =>
      expect(liveText()).toContain("Grund für „Alter Ficus“ gespeichert: verkauft."),
    );
    expect(toastText()).toBe("");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(posts).toHaveLength(1);
  });

  it("US-BES-07 · US-QS-32 the reason the page saved shows in the meta line of the row, when the keeper goes back", async () => {
    fakeServer({ startArchived: [entry({ archivedReason: "" })] });
    render(page());
    const view = await openArchivedPage();
    await userEvent.selectOptions(await reasonControl(), "verkauft");
    await waitFor(() => expect(plain(view)).toContain("Grund: verkauft"));
    await userEvent.click(within(view).getByRole("button", { name: "Zurück zum Archiv" }));
    const row = await archiveRow("Alter Ficus");
    await waitFor(() => expect(plain(row)).toContain("archiviert am 02.10.2026 · Grund: verkauft"));
  });

  it('US-BES-07 "anderer Grund" is stored as that text: it names a reason without making one up', async () => {
    const { posts } = fakeServer({ startArchived: [entry({ archivedReason: "" })] });
    render(page());
    await openArchivedPage();
    await userEvent.selectOptions(await reasonControl(), "anderer Grund");
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toEqual({ reason: "anderer Grund" });
    await waitFor(() => expect(plain(document.body)).toContain("Grund: anderer Grund"));
  });

  it("US-BES-07 a changed pick is a new write (a new key); the same pick sends the same key", async () => {
    const { posts } = fakeServer({ startArchived: [entry({ archivedReason: "" })] });
    render(page());
    await openArchivedPage();
    await userEvent.selectOptions(await reasonControl(), "getauscht");
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    await userEvent.selectOptions(await reasonControl(), "verschenkt");
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    expect(posts.map((p) => p.body["reason"])).toEqual(["getauscht", "verschenkt"]);
    expect(posts[0]?.key).not.toBe(posts[1]?.key);
    await waitFor(() => expect(plain(document.body)).toContain("Grund: verschenkt"));
  });

  it('US-BES-07 the placeholder clears the reason again: the page says "Grund unbekannt" and the live region says it was removed', async () => {
    const { posts } = fakeServer({ startArchived: [entry()] });
    render(page());
    await openArchivedPage();
    const control = await reasonControl();
    expect(control.value).toBe("eingegangen");
    await userEvent.selectOptions(control, "Grund wählen (optional)");
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({
      path: "/specimens/e9/archive-reason",
      body: { reason: null },
    });
    await waitFor(() => expect(plain(document.body)).toContain("Grund unbekannt"));
    expect((await reasonControl()).value).toBe("");
    await waitFor(() => expect(liveText()).toContain("Grund für „Alter Ficus“ entfernt."));
  });

  it("US-BES-07 · P-10 a reason the API or the AI wrote as free text is shown as an entry of the control, not hidden", async () => {
    fakeServer({ startArchived: [entry({ archivedReason: "an die Nachbarin" })] });
    render(page());
    await openArchivedPage();
    const control = await reasonControl();
    expect(control.value).toBe("an die Nachbarin");
    expect(Array.from(control.options).map((o) => o.textContent)).toContain("an die Nachbarin");
    expect(plain(document.body)).toContain("Grund: an die Nachbarin");
  });

  it("US-BES-07 · SG-FEED-01 · P-10 a refused write is an alert on the page with the text of its code; the control shows the stored reason again", async () => {
    const { posts } = fakeServer({
      startArchived: [entry({ archivedReason: "" })],
      archivedError: refused("specimen.not_archived", "Nicht archiviert."),
    });
    render(page());
    const view = await openArchivedPage();
    await userEvent.selectOptions(await reasonControl(), "verkauft");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("ist nicht archiviert");
    expect(view.contains(alert)).toBe(true);
    expect(toastText()).toBe("");
    expect(liveText()).not.toContain("gespeichert");
    await waitFor(async () => expect((await reasonControl()).value).toBe(""));
    expect(plain(view)).toContain("Grund unbekannt");
    expect(posts).toHaveLength(1);
  });

  it("US-BES-07 · P-10 the next pick clears the old refusal of the page", async () => {
    const server: Parameters<typeof fakeServer>[0] = {
      startArchived: [entry({ archivedReason: "" })],
      archivedError: refused("specimen.not_archived", "Nicht archiviert."),
    };
    fakeServer(server);
    render(page());
    await openArchivedPage();
    await userEvent.selectOptions(await reasonControl(), "verkauft");
    await screen.findByRole("alert");
    delete server.archivedError;
    await userEvent.selectOptions(await reasonControl(), "verkauft");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    await waitFor(() => expect(plain(document.body)).toContain("Grund: verkauft"));
  });

  it("US-BES-07 restoring an entry with a reason still works from the same page", async () => {
    const { posts } = fakeServer({ startArchived: [entry({ id: "e1", name: "Bogenhanf" })] });
    render(page());
    await openArchivedPage("Bogenhanf");
    await userEvent.selectOptions(await reasonControl(), "abgegeben");
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    await userEvent.click(await restoreButton());
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]?.path).toBe("/specimens/e1/restore");
  });
});

// US-QS-32 · issue 1912 (owner decision 2026-12-17): the row and the page of an archived plant show its photo and its history.
const PHOTO = { url: "/specimens/e9/measurements/m1/photo?v=1", date: "2026-09-20" };
const photoAsks = (fetchFn: ReturnType<typeof fakeServer>["fetchFn"]) =>
  fetchFn.mock.calls.map(([url]) => String(url)).filter((url) => url.includes("/photo"));
/** The page with the part the app wires for the history of an archived plant (`care` in the app, here a stand-in). */
const pageWithHistory = (history: (e: ArchivedEntry) => ReactNode) => (
  <AnnouncerProvider>
    <MemoryRouter initialEntries={["/"]}>
      <ArchiveBench />
      <CollectionPage
        api="http://api"
        token={async () => "tok"}
        onSpeciesChoose={vi.fn()}
        plantSlots={{ archivedHistory: history }}
      />
    </MemoryRouter>
  </AnnouncerProvider>
);

describe("US-QS-32 · #1912 the row of an archived plant shows its photo, else the drawn placeholder (P-08, P-10)", () => {
  it("US-QS-32 · #1912 a plant with a photo shows it in the 56 px thumbnail, asked in its thumbnail size", async () => {
    const { fetchFn } = fakeServer({ startArchived: [entry({ photo: PHOTO })] });
    URL.createObjectURL = vi.fn(() => "blob:archived");
    render(page());
    await openArchive();
    const row = await archiveRow("Alter Ficus");
    await waitFor(() =>
      expect(row.querySelector("img")?.getAttribute("src")).toBe("blob:archived"),
    );
    expect(photoAsks(fetchFn)).toEqual([
      "http://api/specimens/e9/measurements/m1/photo?v=1&size=thumb",
    ]);
  });

  it("US-QS-32 · #1912 a plant without a photo asks for none and shows the drawn placeholder", async () => {
    const { fetchFn } = fakeServer({
      startArchived: [entry({ id: "e9", photo: null }), entry({ id: "e8", name: "Ohne Angabe" })],
    });
    render(page());
    await openArchive();
    for (const name of ["Alter Ficus", "Ohne Angabe"]) {
      const row = await archiveRow(name);
      expect(row.querySelector("img")).toBeNull();
      expect(row.querySelector('[class~="size-[56px]"] svg')).not.toBeNull();
    }
    expect(photoAsks(fetchFn)).toEqual([]);
  });
});

describe("US-QS-32 · #1912 the page of an archived plant shows its photo and its history, read-only (P-08, P-10)", () => {
  it("US-QS-32 · #1912 the photo stands at the top of the page and opens in the viewer of the app", async () => {
    const { fetchFn } = fakeServer({ startArchived: [entry({ photo: PHOTO })] });
    URL.createObjectURL = vi.fn(() => "blob:archived");
    render(page());
    const view = await openArchivedPage();
    const photo = await within(view).findByRole("button", {
      name: "Foto von Alter Ficus groß öffnen",
    });
    expect(photo.querySelector("img")?.getAttribute("src")).toBe("blob:archived");
    expect(photo.querySelector("img")?.getAttribute("alt")).toBe(
      "Foto von Alter Ficus vom 20.09.2026",
    );
    // The page asks for the stored copy, not the thumbnail of the row.
    expect(photoAsks(fetchFn)).toContain("http://api/specimens/e9/measurements/m1/photo?v=1");
    expect(view.querySelector("a[target='_blank']")).toBeNull();
  });

  it("US-QS-32 · #1912 · P-08 a plant without a photo says so and invents none", async () => {
    const { fetchFn } = fakeServer({ startArchived: [entry({ photo: null })] });
    render(page());
    const view = await openArchivedPage();
    expect(within(view).getByText("Noch kein Foto")).toBeTruthy();
    expect(view.querySelector("img")).toBeNull();
    expect(photoAsks(fetchFn)).toEqual([]);
  });

  it("US-QS-32 · #1912 the section „Verlauf“ holds the history part the app wires, for this plant", async () => {
    fakeServer({ startArchived: [entry({ id: "e7", name: "Aloe" })] });
    render(pageWithHistory((e) => <p>Verlauf von {e.id}</p>));
    const view = await openArchivedPage("Aloe");
    const section = within(view).getByRole("region", { name: "Verlauf" });
    expect(within(section).getByRole("heading", { level: 2, name: "Verlauf" })).toBeTruthy();
    expect(within(section).getByText("Verlauf von e7")).toBeTruthy();
    // The one heading of the page is still the plant's name (Q-68).
    expect(within(view).getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("US-QS-32 · #1912 the section comes after the restore action, so the action stays in view", async () => {
    fakeServer({ startArchived: [entry()] });
    render(pageWithHistory(() => <p>Eintrag</p>));
    const view = await openArchivedPage();
    const restore = await restoreButton();
    const section = within(view).getByRole("region", { name: "Verlauf" });
    expect(
      restore.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("US-QS-32 · #1912 without a wired history the page has no empty section and no write control", async () => {
    fakeServer({ startArchived: [entry()] });
    render(page());
    const view = await openArchivedPage();
    expect(within(view).queryByRole("region", { name: "Verlauf" })).toBeNull();
    expect(within(view).queryByRole("button", { name: /Messen|Messung erfassen/ })).toBeNull();
  });
});

describe("US-QS-32 · SG-TYPE-06 the archive sets a scientific species name in italics (issue 2175)", () => {
  const latin = { speciesName: "Ficus benjamina", speciesLatinName: "Ficus benjamina" };

  it("US-QS-32 · SG-TYPE-08 the species in the meta line of a named plant is italic, the own name is not", async () => {
    fakeServer({ startArchived: [entry({ ...latin, name: "Ficus benjamina – Ecke" })] });
    render(page());
    await openArchive();
    const archived = await screen.findByRole("region", { name: "Archiv" });
    const row = archived.querySelector("[data-object-row]") as HTMLElement;
    expect(Array.from(row.querySelectorAll("i")).map((i) => i.textContent)).toEqual([
      "Ficus benjamina",
    ]);
    expect(row.querySelectorAll("[data-meta-part]").length).toBeGreaterThan(1);
  });

  it("US-QS-32 · SG-TYPE-08 a plant titled by its scientific species name is italic in the row and on its page", async () => {
    fakeServer({ startArchived: [entry({ ...latin, name: "Ficus benjamina" })] });
    render(page());
    await openArchive();
    const archived = await screen.findByRole("region", { name: "Archiv" });
    const row = archived.querySelector("[data-object-row]") as HTMLElement;
    expect(row.querySelector("i")?.textContent).toBe("Ficus benjamina");
    await userEvent.click(await archiveRow("Ficus benjamina"));
    const view = await plantPage("Ficus benjamina");
    const heading = within(view).getByRole("heading", { level: 1 });
    expect(heading.querySelector("i")?.textContent).toBe("Ficus benjamina");
  });
});

describe("US-QS-30 the undos of the archive and the reason of an archived plant write at once (US-BES-07)", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · offline 'Rückgängig' after an archive says why and restores nothing", async () => {
    const { posts } = fakeServer();
    render(page());
    await archiveBogenhanf();
    const undo = await undoButton();
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    goOffline();
    expectInactiveOffline(undo);
    await userEvent.click(undo);
    expect(posts).toHaveLength(1);
    goOnline();
    expect(undo.hasAttribute("aria-disabled")).toBe(false);
  });

  it("US-QS-30 · offline 'Rückgängig' after a restore says why and archives nothing", async () => {
    const { posts } = archivedBogenhanf();
    render(page());
    await tapRestore();
    const undo = await restoreUndo();
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    goOffline();
    expectInactiveOffline(undo);
    await userEvent.click(undo);
    expect(posts).toHaveLength(1);
  });

  it("US-QS-30 · offline 'Grund angeben' says why, keeps its value and sends nothing", async () => {
    const { posts } = fakeServer({ startArchived: [entry({ archivedReason: "" })] });
    render(page());
    await openArchivedPage();
    const control = await reasonControl();
    goOffline();
    expectInactiveOffline(control);
    await userEvent.selectOptions(control, "verkauft");
    expect(control.value).toBe("");
    expect(posts).toEqual([]);
    goOnline();
    expect(control.hasAttribute("aria-disabled")).toBe(false);
  });
});

describe("US-QS-14 issue 1697 · the archive while it loads or fails has its header and its own shape", () => {
  it("US-QS-14 issue 1697 · shows the title, the way back and rows at once, never the gallery of plants", () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
    render(page(ARCHIVE_PATH));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Archiv");
    expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Archiv wird geladen");
    expect(status.querySelectorAll("li")).toHaveLength(3);
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("US-QS-14 issue 1697 · a failed load keeps the title and the way back", async () => {
    vi.stubGlobal("fetch", () => response(500, { error: { code: "internal", text: "x" } }));
    render(page(ARCHIVE_PATH));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Archiv");
    expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
  });
});
