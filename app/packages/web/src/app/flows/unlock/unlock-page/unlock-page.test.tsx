// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigationType } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import type { UnlockEntry } from "../model/unlock-api";
import { UnlocksProvider } from "../model/unlocks/unlocks";
import { useLockPages } from "../lock-pages/lock-pages";
import { LockedRows } from "../locked-rows/locked-rows";
import { filledIn, hasOwnBorder, isFilled, isPlain } from "@/shared/ui/button.roles";
import { LockedPage, LockedTile } from "../locked-rows/collapsed-rows/collapsed-rows";
import { UnlockPage } from "./unlock-page";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import table from "./unlock-page.de.json";
import { UnlockSkeleton } from "./unlock-page.skeleton";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

const open = (id: string): UnlockEntry =>
  ({
    id,
    state: "open",
    announced: true,
    reasons: [],
    ways: [],
    mayUnlockNow: false,
  }) as UnlockEntry;
const friends = (): UnlockEntry =>
  ({
    id: "friends",
    state: "locked",
    announced: true,
    reasons: [{ kind: "specimens", needed: 5, have: 2 }],
    ways: [{ kind: "add_specimens", missing: 3 }],
    mayUnlockNow: true,
  }) as UnlockEntry;
const swapping = (over: Partial<UnlockEntry> = {}): UnlockEntry =>
  ({
    id: "swapping",
    state: "locked",
    announced: true,
    reasons: [{ kind: "specimens", needed: 5, have: 2 }],
    ways: [{ kind: "add_specimens", missing: 3 }],
    mayUnlockNow: true,
    ...over,
  }) as UnlockEntry;

function server(list: () => UnlockEntry[], post?: () => Promise<Response>) {
  const posts: { path: string; body: Record<string, unknown>; key: string | undefined }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      if (u.pathname === "/onboarding/unlocks" && (init?.method ?? "GET") === "GET")
        return response(200, { functions: list() });
      if (init?.method === "POST") {
        posts.push({
          path: u.pathname,
          body: JSON.parse(String(init.body)) as Record<string, unknown>,
          key: (init.headers as Record<string, string>)["Idempotency-Key"],
        });
        return post ? post() : response(201, {});
      }
      return response(404, {});
    }),
  );
  return posts;
}

/** The address the tests check (a stale `?sheet` is taken out of it, US-QS-18) and how the keeper got there; kept out of the DOM on purpose. */
let address = "";
let arrival = "";
function Address() {
  const { pathname, search } = useLocation();
  address = `${pathname}${search}`;
  arrival = useNavigationType();
  return null;
}

/** "Freunde" as the app draws it: the lock page at its own address while locked, the page itself once open (US-ONB-05, FR-ONB-02). */
function FriendsAtItsAddress() {
  const lock = useLockPages("http://api", token);
  return lock.page("friends") ?? <h1>Freunde-Seite</h1>;
}

/** A function's page at its own address as the app draws it: the lock page while locked, the page itself once open. */
function AtItsAddress({ id }: { id: string }) {
  const lock = useLockPages("http://api", token);
  return lock.page(id) ?? <h1>Seite</h1>;
}

/** The tile as "Heute" draws it (count and name in one link) and its page `/today/locked`. */
function Collapsed() {
  return (
    <LockedTile
      tile={(n, label, section) => (
        <Link to={`/today/${section}`}>
          {n} {label}
        </Link>
      )}
    />
  );
}

/** An entry of the history of the test router: an address, or an address with the state its link carried. */
type Entry = string | { pathname: string; state?: unknown };

/** Renders the app's routes at `path`; `before` are the entries below it, so a chevron can go one step back. */
const page = (path: Entry, before: string[] = []) =>
  render(
    <MemoryRouter initialEntries={[...before, path]} initialIndex={before.length}>
      <Address />
      <UnlocksProvider api="http://api" token={token}>
        <Routes>
          <Route path="/unlock/:id" element={<UnlockPage api="http://api" token={token} />} />
          <Route path="/friends" element={<FriendsAtItsAddress />} />
          <Route path="/friends/exchange" element={<AtItsAddress id="swapping" />} />
          <Route path="/collection/labels" element={<AtItsAddress id="pot_labels" />} />
          <Route path="/collection" element={<LockedRows />} />
          <Route path="/account/functions" element={<p>Funktionsübersicht</p>} />
          <Route path="/" element={<LockedRows />} />
          <Route path="/collapsed" element={<Collapsed />} />
          <Route path="/today" element={<Collapsed />} />
          <Route path="/today/locked" element={<LockedPage />} />
        </Routes>
      </UnlocksProvider>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-ONB-05 lock page", () => {
  it("US-ONB-05 a direct link to a locked function shows reason and way and the unlock button", async () => {
    server(() => [swapping()]);
    page("/unlock/swapping");
    expect(await screen.findByRole("button", { name: "Jetzt freischalten" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Tauschbörse" })).toBeTruthy();
    expect(screen.getByText(/Tauschbörse: lege noch 3 Pflanzen an\./)).toBeTruthy();
    expect(screen.getByText("Noch gesperrt")).toBeTruthy();
  });

  it("US-ONB-05 the lock page says in one sentence what the function is for and leads back to the overview", async () => {
    server(() => [swapping()]);
    page("/unlock/swapping");
    expect(
      await screen.findByText("Tausche Pflanzen und Stecklinge mit deinen Freunden."),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Alle Funktionen ansehen" }).getAttribute("href")).toBe(
      "/account/functions",
    );
  });

  it("US-ONB-05 one tap unlocks with the time zone and a key, then says what may be empty and what to do next", async () => {
    let unlocked = false;
    const posts = server(
      () => [unlocked ? open("swapping") : swapping()],
      async () => {
        unlocked = true;
        return response(201, {});
      },
    );
    const user = userEvent.setup();
    page("/unlock/swapping");
    await user.click(await screen.findByRole("button", { name: "Jetzt freischalten" }));
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain("Tauschbörse ist jetzt freigeschaltet.");
    expect(status.textContent).toContain("Du hast noch keine Freunde zum Tauschen");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.path).toBe("/onboarding/unlocks/swapping");
    expect(typeof posts[0]?.body["timeZone"]).toBe("string");
    expect(posts[0]?.key).toBeTruthy();
    expect(await screen.findByRole("link", { name: "Tauschbörse öffnen" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Jetzt freischalten" })).toBeNull();
    // The button is gone: the focus is on the heading, not on the body (WCAG 2.4.3).
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { level: 1, name: "Tauschbörse" }),
    );
  });

  it("US-ONB-05 · US-QS-32 F-0336 'Jetzt freischalten' on /unlock/friends ends on /friends: the address is replaced and no framed result box shows (SG-FEED-01)", async () => {
    let unlocked = false;
    const posts = server(
      () => [unlocked ? open("friends") : friends()],
      async () => {
        unlocked = true;
        return response(201, {});
      },
    );
    const user = userEvent.setup();
    page("/unlock/friends");
    await user.click(await screen.findByRole("button", { name: "Jetzt freischalten" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Freunde-Seite" })).toBeTruthy();
    expect(posts).toHaveLength(1);
    expect(posts[0]?.path).toBe("/onboarding/unlocks/friends");
    // The address of the lock page is gone from the history: Back does not lead into it again.
    expect(address).toBe("/friends");
    expect(arrival).toBe("REPLACE");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText(/ist jetzt freigeschaltet/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Freunde öffnen" })).toBeNull();
  });

  it("US-ONB-05 US-QS-32 the unlock on a lock page loaded by its address puts the focus on the heading of the function, not on the body", async () => {
    let unlocked = false;
    server(
      () => [unlocked ? open("friends") : friends()],
      async () => {
        unlocked = true;
        return response(201, {});
      },
    );
    render(
      <AnnouncerProvider>
        <MemoryRouter initialEntries={["/unlock/friends"]}>
          <main id="inhalt" tabIndex={-1}>
            <RouteFocus titleOf={() => "Freunde"} />
            <UnlocksProvider api="http://api" token={token}>
              <Routes>
                <Route path="/unlock/:id" element={<UnlockPage api="http://api" token={token} />} />
                <Route path="/friends" element={<h1>Freunde-Seite</h1>} />
              </Routes>
            </UnlocksProvider>
          </main>
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Jetzt freischalten" }));
    const heading = await screen.findByRole("heading", { level: 1, name: "Freunde-Seite" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("US-ONB-05 · US-QS-32 F-0336 the same unlock from the lock page at /friends itself turns it into the page and stays at that address", async () => {
    let unlocked = false;
    server(
      () => [unlocked ? open("friends") : friends()],
      async () => {
        unlocked = true;
        return response(201, {});
      },
    );
    const user = userEvent.setup();
    page("/friends");
    expect(await screen.findByRole("heading", { level: 1, name: "Freunde" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Jetzt freischalten" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Freunde-Seite" })).toBeTruthy();
    expect(address).toBe("/friends");
    expect(arrival).not.toBe("REPLACE");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("US-ONB-05 · US-QS-32 F-0336 another function keeps the status line and the link after the unlock (the landing covers Freunde only)", async () => {
    let unlocked = false;
    server(
      () => [unlocked ? open("swapping") : swapping()],
      async () => {
        unlocked = true;
        return response(201, {});
      },
    );
    const user = userEvent.setup();
    page("/unlock/swapping");
    await user.click(await screen.findByRole("button", { name: "Jetzt freischalten" }));
    expect((await screen.findByRole("status")).textContent).toContain("ist jetzt freigeschaltet.");
    expect(address).toBe("/unlock/swapping");
  });

  it("US-ONB-05 · US-QS-32 · SG-STATE-03 a refused unlock stays visible under the error mark with the German text of its code (P-10)", async () => {
    server(
      () => [swapping()],
      () =>
        response(404, {
          error: { code: "onboarding.unknown_function", text: "raw server text" },
        }),
    );
    const user = userEvent.setup();
    page("/unlock/swapping");
    await user.click(await screen.findByRole("button", { name: "Jetzt freischalten" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Diese Funktion kennt die App nicht");
    expect(hasErrorMark(alert)).toBe(true);
    expect(alert.textContent).not.toContain("raw server text");
    expect(screen.getByRole("button", { name: "Jetzt freischalten" })).toBeTruthy();
  });

  it("US-ONB-05 an open or unknown function is never a blank page: it links on", async () => {
    server(() => [open("friends")]);
    page("/unlock/friends");
    expect(await screen.findByText("Freunde ist offen.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Freunde öffnen" })).toBeTruthy();
    cleanup();
    page("/unlock/nonsense");
    const unknown = { name: "Diese Funktion gibt es hier nicht" };
    expect(await screen.findByRole("heading", unknown)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zu Heute" }).getAttribute("href")).toBe("/today");
    expect(screen.getByText("Unter dieser Adresse findest du keine Funktion.")).toBeTruthy();
    expect(screen.queryByText(/Start/)).toBeNull();
  });

  it("US-ONB-05 · A-03 an open function is a card with the button that opens it, not an underlined sentence", async () => {
    server(() => [open("friends")]);
    page("/unlock/friends");
    const opener = await screen.findByRole("link", { name: "Freunde öffnen" });
    expect(opener.className).toContain("bg-primary");
    expect(opener.className).not.toContain("underline");
    expect(screen.getByRole("link", { name: "Alle Funktionen ansehen" }).className).not.toContain(
      "underline",
    );
  });

  it("US-QS-18 F-0103 the page at its address with nothing locked shows its empty line and the way to Heute, not a silent fallback", async () => {
    server(() => [open("swapping")]);
    page("/today/locked");
    expect(await screen.findByText("Alle Funktionen sind offen.")).toBeTruthy();
    expect(address).toBe("/today/locked");
    await userEvent.click(screen.getByRole("button", { name: "Zu Heute" }));
    expect(address).toBe("/today");
  });

  it("US-QS-18 the page at its address with a locked function shows its rows and keeps the address", async () => {
    server(() => [swapping()]);
    page("/today/locked");
    expect(await screen.findByRole("link", { name: /Tauschbörse/ })).toBeTruthy();
    expect(address).toBe("/today/locked");
  });

  it("US-ONB-05 a failed load shows the error with a retry, not an empty page (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(500, { error: { code: "input.invalid", text: "x" } }),
      ),
    );
    page("/unlock/swapping");
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });
});

describe("US-ONB-05 locked rows", () => {
  it("US-ONB-05 · F-0031 locked functions stay visible as rows with the function's name, its purpose and the condition as a sentence, and link to the lock page", async () => {
    server(() => [open("pokedex"), swapping()]);
    page("/");
    const row = await screen.findByRole("link", {
      name: /Tauschbörse Tausche .*Braucht noch 3.Pflanzen\./,
    });
    expect(within(row).getByText(/^Braucht noch 3.Pflanzen\.$/)).toBeTruthy();
    expect(row.getAttribute("href")).toBe("/unlock/swapping");
    expect(screen.queryByText(/Pokédex/)).toBeNull();
  });

  it("US-ONB-05 calm mode: an unannounced function gets no row, not even as locked", async () => {
    server(() => [swapping({ announced: false })]);
    page("/");
    await vi.waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(screen.queryByText("Noch nicht geöffnet")).toBeNull();
  });

  it("US-ONB-05 / FR-ONB-06 every account counts as many: all open means no row, no mark, no change", async () => {
    server(() => [open("friends"), open("swapping"), open("year_in_review")]);
    const { container } = page("/");
    await vi.waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });

  it("US-ONB-05 / FR-ONB-03 a failing lock request marks nothing as locked (the lock is no permission)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => response(500, {})),
    );
    const { container } = page("/");
    await vi.waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});

/** The group of the page `/today/locked` whose rows open with plants (US-ONB-05, Q-53). */
const PLANTS_GROUP = "Öffnet sich mit deinen Pflanzen";

describe("US-QS-18 locked functions on Heute", () => {
  beforeAll(() => {
    Element.prototype.setPointerCapture ??= () => undefined;
    window.matchMedia ??= ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
      onchange: null,
    })) as unknown as typeof window.matchMedia;
  });

  it("US-QS-15 · US-QS-18 the locked functions are one tile 'n Noch gesperrt' that opens a page with the rows as one scroll list", async () => {
    server(() => [swapping(), swapping({ id: "friends" })]);
    page("/today");
    const row = await screen.findByRole("link", { name: "2 Noch gesperrt" });
    expect(row.getAttribute("href")).toBe("/today/locked");
    await userEvent.click(row);
    await waitFor(() => expect(address).toBe("/today/locked"));
    expect(screen.queryByRole("dialog")).toBeNull();
    const rows = await screen.findByRole("region", { name: PLANTS_GROUP });
    expect(within(rows).getAllByRole("link")).toHaveLength(2);
    // The rows are the scroll content of the page, no pages (US-QS-15).
    expect(rows.querySelector("[data-page-fit]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
  });

  it("US-QS-32 · SG-COPY-03 · F-0029 the tile and the mark of the bar are one name, 'Noch gesperrt'; its page says how the rows open (Q-53)", async () => {
    server(() => [swapping(), swapping({ id: "friends" })]);
    page("/collapsed");
    const tile = await screen.findByRole("link", { name: "2 Noch gesperrt" });
    expect(tile.textContent).toContain("Noch gesperrt");
    expect(screen.queryByRole("link", { name: /Noch nicht geöffnet|Ungeöffnet/ })).toBeNull();
    await userEvent.click(tile);
    expect(await screen.findByRole("region", { name: PLANTS_GROUP })).toBeTruthy();
  });

  it("US-QS-32 · US-ACH-07 · F-0099 the tile counts only the functions that are really locked: the wishlist, the suggestions and the devices that work are not among them", async () => {
    server(() => [
      swapping(),
      swapping({ id: "wishlist" }),
      swapping({ id: "discover" }),
      swapping({ id: "equipment" }),
      swapping({ id: "ai_access" }),
      swapping({ id: "care_rhythm" }),
      swapping({ id: "anniversaries" }),
      swapping({ id: "year_in_review" }),
      swapping({ id: "friends" }),
    ]);
    page("/collapsed");
    const tile = await screen.findByRole("link", { name: "2 Noch gesperrt" });
    await userEvent.click(tile);
    const rows = await screen.findByRole("region", { name: PLANTS_GROUP });
    const names = within(rows)
      .getAllByRole("link")
      .map((l) => l.getAttribute("href"));
    expect(names).toEqual(["/unlock/swapping", "/unlock/friends"]);
    expect(
      screen.queryByText(
        /Wunschliste|Vorschläge entdecken|Geräte|KI-Zugang|Pflegerhythmus|Jubiläen|Jahresrückblick/,
      ),
    ).toBeNull();
  });

  it("US-QS-32 · F-0099 a tile of staged functions only shows no tile at all", async () => {
    server(() => [swapping({ id: "wishlist" }), swapping({ id: "equipment" })]);
    page("/collapsed");
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-QS-32 · F-0099 the lock page of a function that works says it is open, with no 'Jetzt freischalten'", async () => {
    server(() => [swapping({ id: "wishlist" })]);
    page("/unlock/wishlist");
    expect(await screen.findByText("Wunschliste ist offen.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Jetzt freischalten" })).toBeNull();
    expect(screen.queryByText("Noch gesperrt")).toBeNull();
    expect(screen.getByRole("link", { name: "Wunschliste öffnen" })).toBeTruthy();
  });

  it("US-QS-18 nothing locked shows no tile", async () => {
    server(() => [open("swapping")]);
    page("/collapsed");
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("US-QS-14 · US-ONB-05 the unlock pages are one card with buttons", () => {
  it("US-QS-14 an unknown function is one card: the sentence and two buttons, none of them underlined", async () => {
    server(() => [open("friends")]);
    page("/unlock/nonsense");
    const heading = await screen.findByRole("heading", {
      level: 2,
      name: "Diese Funktion gibt es hier nicht",
    });
    const card = heading.closest(".bg-card") as HTMLElement;
    const start = within(card).getByRole("link", { name: "Zu Heute" });
    const all = within(card).getByRole("link", { name: "Alle Funktionen ansehen" });
    expect(start.className).not.toContain("underline");
    expect(all.className).not.toContain("underline");
    expect(isPlain(all)).toBe(true);
    expect(isFilled(start)).toBe(true);
  });

  it("US-QS-14 · US-QS-32 · SG-STATE-03 · SG-STATE-09 a failed unlock page is the error state: its mark and the retry inside the alert (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(500, { error: { code: "input.invalid", text: "x" } }),
      ),
    );
    page("/unlock/swapping");
    const alert = await screen.findByRole("alert");
    expect(alert.querySelector("svg.lucide-circle-alert")).not.toBeNull();
    expect(within(alert).getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });
});

describe("US-QS-15 · SG-STATE-09 a locked page is a state that fills the page", () => {
  it("US-QS-15 · US-ONB-05 has 24 px padding, 16 px between its parts and its button in the middle", async () => {
    server(() => [swapping()]);
    page("/unlock/swapping");
    const unlock = await screen.findByRole("button", { name: "Jetzt freischalten" });
    const card = unlock.closest(".bg-card") as HTMLElement;
    expect(card.className).toContain("p-6");
    expect((card.firstElementChild as HTMLElement).className).toContain("gap-4");
    expect((unlock.parentElement as HTMLElement).className).toContain("justify-center");
  });
});

describe("US-QS-15 the unlock pages are one screen (DS-61, NFR-13)", () => {
  it("US-QS-15 a locked function's card is the one-screen frame: at 200 % text only its content region scrolls", async () => {
    server(() => [swapping()]);
    page("/unlock/swapping");
    const heading = await screen.findByRole("heading", { level: 1, name: "Tauschbörse" });
    expect(heading.closest("section")?.hasAttribute("data-scroll-region")).toBe(false);
  });

  it("US-QS-15 an open function's card is the one-screen frame too", async () => {
    server(() => [open("friends")]);
    page("/unlock/friends");
    const heading = await screen.findByRole("heading", { level: 1, name: "Freunde" });
    expect(heading.closest("section")?.hasAttribute("data-scroll-region")).toBe(false);
  });

  it("US-QS-15 an unknown function and a failed load are one-screen frames too", async () => {
    server(() => [open("friends")]);
    page("/unlock/nonsense");
    const unknown = await screen.findByRole("heading", { level: 1 });
    expect(unknown.closest("section")?.hasAttribute("data-scroll-region")).toBe(false);
    cleanup();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(500, { error: { code: "input.invalid", text: "x" } }),
      ),
    );
    page("/unlock/swapping");
    await screen.findByRole("alert");
    const failed = screen.getByRole("heading", { level: 1 });
    expect(failed.closest("section")?.hasAttribute("data-scroll-region")).toBe(false);
  });
});

describe("US-QS-14 issue 1697 · a locked function show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(<UnlockSkeleton label={table["loading"]} />, table["loading"]));
});

describe("US-QS-32 · SG-BTN-01 the unlock pages have one filled button and a plain way to the overview (FX-39 sweep 3)", () => {
  it("US-QS-32 · SG-BTN-02 a locked function: 'Jetzt freischalten' is the one filled button, 'Alle Funktionen ansehen' is plain and has no border", async () => {
    server(() => [swapping()]);
    page("/unlock/swapping");
    const unlock = await screen.findByRole("button", { name: "Jetzt freischalten" });
    const all = screen.getByRole("link", { name: "Alle Funktionen ansehen" });
    expect(isFilled(unlock)).toBe(true);
    expect(isPlain(all)).toBe(true);
    expect(hasOwnBorder(all)).toBe(false);
    expect(filledIn(document.body)).toEqual([unlock]);
  });

  it("US-QS-32 · SG-BTN-02 an open function: the button that opens it is the one filled button, the way to the overview is plain", async () => {
    server(() => [open("friends")]);
    page("/unlock/friends");
    const start = await screen.findByRole("link", { name: /öffnen$/ });
    const all = screen.getByRole("link", { name: "Alle Funktionen ansehen" });
    expect(isPlain(all)).toBe(true);
    expect(filledIn(document.body)).toEqual([start]);
  });
});

/** The one h1 of the page: it stands in the header row of the frame, never inside a card (SG-HEAD-03, SG-HEAD-04). */
async function frameTitle(): Promise<HTMLElement> {
  const title = await screen.findByRole("heading", { level: 1 });
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(title.closest("[data-page-header]")).not.toBeNull();
  expect(title.closest(".bg-card")).toBeNull();
  return title;
}

const labels = (): UnlockEntry => swapping({ id: "pot_labels" } as Partial<UnlockEntry>);

describe("US-QS-32 the lock view is a pushed page (issue 1949, F-0193)", () => {
  it.each([
    ["a locked function", "/unlock/swapping", () => [swapping()]],
    ["an open function", "/unlock/friends", () => [open("friends")]],
    ["an unknown function", "/unlock/nonsense", () => [open("friends")]],
  ] as const)(
    "US-QS-32 · SG-HEAD-03 the title of %s is the one h1 of the frame, not a card title",
    async (_, path, list) => {
      server(list);
      page(path);
      await screen.findByRole("link", { name: "Alle Funktionen ansehen" });
      await frameTitle();
    },
  );

  it("US-QS-32 · SG-HEAD-04 the frame keeps its one h1 while the states load and when they fail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined)),
    );
    page("/unlock/swapping");
    expect((await frameTitle()).textContent).toBe("Tauschbörse");
    cleanup();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(500, { error: { code: "input.invalid", text: "x" } }),
      ),
    );
    page("/unlock/swapping");
    await screen.findByRole("alert");
    expect((await frameTitle()).textContent).toBe("Tauschbörse");
  });

  it.each(["/collection/labels", "/unlock/pot_labels"])(
    "US-QS-32 · US-BES-17 the lock view of the label page at %s is titled like the page it locks",
    async (path) => {
      server(() => [labels()]);
      page(path);
      await screen.findByRole("button", { name: "Jetzt freischalten" });
      expect((await frameTitle()).textContent).toBe("Etiketten drucken");
    },
  );

  it("US-QS-32 · SG-NAV-09 an unknown function says so in its title and in its card, and leads on", async () => {
    server(() => [open("friends")]);
    page("/unlock/nonsense");
    await screen.findByRole("heading", { level: 2, name: "Diese Funktion gibt es hier nicht" });
    expect((await frameTitle()).textContent).toBe("Seite nicht gefunden");
  });

  it("US-QS-32 · SG-HEAD-04 the locked label page has the chevron to the Sammlung", async () => {
    server(() => [labels()]);
    page("/collection/labels");
    const back = await screen.findByRole("link", { name: "Zurück zur Sammlung" });
    expect(back.getAttribute("href")).toBe("/collection");
  });

  it("US-QS-32 · SG-NAV-05 the locked destination Freunde has its title and no way back", async () => {
    server(() => [friends()]);
    page("/friends");
    await screen.findByRole("button", { name: "Jetzt freischalten" });
    expect((await frameTitle()).textContent).toBe("Freunde");
    expect(screen.queryByRole("link", { name: /^Zurück/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Zurück/ })).toBeNull();
  });

  it("US-QS-32 · SG-HEAD-04 the locked exchange leads back to Freunde", async () => {
    server(() => [swapping()]);
    page("/friends/exchange");
    const back = await screen.findByRole("link", { name: "Zurück zu Freunde" });
    expect(back.getAttribute("href")).toBe("/friends");
  });

  it("US-QS-32 · Q-161 a direct link to a lock view leads back to Heute, replacing the entry", async () => {
    server(() => [swapping()]);
    page("/unlock/swapping");
    await userEvent.click(await screen.findByRole("button", { name: "Zurück zu Heute" }));
    expect(address).toBe("/today");
    expect(arrival).toBe("REPLACE");
  });

  it("US-QS-32 · Q-161 the chevron names the destination the lock view was opened from and goes one step back", async () => {
    server(() => [swapping()]);
    page(
      {
        pathname: "/unlock/swapping",
        state: { pagePushed: true, lockOrigin: "/account/functions" },
      },
      ["/account/functions"],
    );
    await userEvent.click(await screen.findByRole("link", { name: "Zurück zu Konto" }));
    expect(address).toBe("/account/functions");
    expect(arrival).toBe("POP");
  });

  it.each([
    ["/today/locked", "Zurück zu Heute"],
    ["/collection", "Zurück zur Sammlung"],
  ])(
    "US-QS-32 · Q-161 a locked row at %s carries its origin, so the chevron leads back there",
    async (from, label) => {
      server(() => [swapping()]);
      page(from);
      await userEvent.click(await screen.findByRole("link", { name: /Tauschbörse Tausche/ }));
      await userEvent.click(await screen.findByRole("link", { name: label }));
      expect(address).toBe(from);
      expect(arrival).toBe("POP");
    },
  );

  it("US-QS-32 · SG-STATE-04 the purpose stands before the condition and the condition before the actions", async () => {
    server(() => [swapping()]);
    page("/unlock/swapping");
    const unlock = await screen.findByRole("button", { name: "Jetzt freischalten" });
    const purpose = screen.getByText("Tausche Pflanzen und Stecklinge mit deinen Freunden.");
    const condition = screen.getByText(/Tauschbörse: lege noch 3 Pflanzen an\./);
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(purpose.compareDocumentPosition(condition) & follows).toBeTruthy();
    expect(condition.compareDocumentPosition(unlock) & follows).toBeTruthy();
  });

  it("US-QS-32 · Q-116 while the first plant is the condition, 'Pflanze anlegen' is filled and 'Jetzt freischalten' plain", async () => {
    server(() => [swapping({ ways: [{ kind: "add_first_specimen" }] } as Partial<UnlockEntry>)]);
    page("/unlock/swapping");
    const add = await screen.findByRole("link", { name: "Pflanze anlegen" });
    expect(add.getAttribute("href")).toBe("/collection?view=plants&sheet=new-plant");
    expect(isFilled(add)).toBe(true);
    expect(isPlain(screen.getByRole("button", { name: "Jetzt freischalten" }))).toBe(true);
    expect(isPlain(screen.getByRole("link", { name: "Alle Funktionen ansehen" }))).toBe(true);
  });

  it("US-QS-32 · Q-116 any other condition keeps 'Jetzt freischalten' as the one filled action", async () => {
    server(() => [swapping()]);
    page("/unlock/swapping");
    expect(isFilled(await screen.findByRole("button", { name: "Jetzt freischalten" }))).toBe(true);
    expect(screen.queryByRole("link", { name: "Pflanze anlegen" })).toBeNull();
  });
});
