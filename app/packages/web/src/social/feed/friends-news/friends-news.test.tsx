// @vitest-environment jsdom
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient, setProfileTimeZone, SCREEN_STALE_TIME } from "../../../shared/data";
import { FriendsBanner } from "../friends-banner/friends-banner";
import { setMarkFailure } from "../friends-banner/mark-failure";
import { FriendsNewsPage, FriendsNewsTile } from "./friends-news";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const ASOF = "2026-10-06T10:00:00.000Z";
const CLARA = {
  friendId: "f1",
  friendName: "Clara",
  speciesLatin: null,
  speciesGerman: "Glücksfeder",
  count: 1,
};
/** The banner of the API: `count` new plants (`items`) and the plants read within the window (`read`, US-SOZ-06). */
const banner = (count: number, read: unknown[] = []) => ({
  firstVisit: false,
  count,
  asOf: ASOF,
  items: count === 0 ? [] : [{ ...CLARA, count }],
  read,
});
const LARS = {
  friendId: "f2",
  friendName: "Lars",
  speciesLatin: "Monstera deliciosa",
  speciesGerman: null,
  count: 1,
};
/**
 * Two friends with new plants (US-QS-32): Clara has two species (2 × Glücksfeder, 1 Efeutute), Lars one. `read` are the
 * plants read within the window, as the API gives them.
 */
const twoFriends = (read: unknown[] = []) => ({
  firstVisit: false,
  count: 4,
  asOf: ASOF,
  items: [
    { ...CLARA, count: 2 },
    { ...CLARA, speciesLatin: "Epipremnum aureum", speciesGerman: null, count: 1 },
    LARS,
  ],
  read,
});

/**
 * A stub of the banner endpoint and of the mark: a mark moves what was new into `read`, as the core does (US-SOZ-06).
 * Every mark is recorded in `posts`.
 */
function server(initial: unknown) {
  let current = initial as ReturnType<typeof banner>;
  const posts: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST" && path === "/feed/seen") {
        posts.push(JSON.parse(String(init.body)));
        current = {
          ...current,
          count: 0,
          items: [],
          read: [...current.items, ...current.read],
        };
        return response(200, { seenAt: ASOF });
      }
      return path === "/feed/banner" ? response(200, current) : response(404, {});
    }),
  );
  return { posts };
}

/**
 * A stub whose first mark fails: `status` is a refusal of the server, `throw` a dropped connection. Later marks work as
 * in `server`, so a later close can send again (US-SOZ-06, P-10).
 */
function serverFailingFirstMark(initial: ReturnType<typeof banner>, how: "status" | "throw") {
  let current = initial;
  const posts: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST" && path === "/feed/seen") {
        posts.push(JSON.parse(String(init.body)));
        if (posts.length === 1) {
          if (how === "throw") throw new TypeError("Failed to fetch");
          return response(500, { error: { code: "system.unexpected", text: "raw" } });
        }
        current = {
          ...current,
          count: 0,
          items: [],
          read: [...current.items, ...current.read],
        };
        return response(200, { seenAt: ASOF });
      }
      return path === "/feed/banner" ? response(200, current) : response(404, {});
    }),
  );
  return { posts };
}

function Address() {
  const { pathname } = useLocation();
  return <output aria-label="Adresse">{pathname}</output>;
}

/** The chevron of the page: it goes where system Back goes (DS-58). */
function Back() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(-1)}>
      Zurück
    </button>
  );
}

/** The tile as "Heute" draws it (count and name in one link) and its page `/today/news`, pushed in the stack of Heute. */
function Today({ at = "/today" }: { at?: string }) {
  return (
    <MemoryRouter initialEntries={["/start", "/today", at]} initialIndex={2}>
      <Routes>
        <Route
          path="/today"
          element={
            <FriendsNewsTile
              api="http://api"
              token={token}
              tile={(n, label, section) => (
                <Link to={`/today/${section}`}>
                  {n} {label}
                </Link>
              )}
            />
          }
        />
        <Route
          path="/today/news"
          element={
            <>
              <h1>Neu bei Freunden</h1>
              <Back />
              <FriendsNewsPage api="http://api" token={token} />
            </>
          }
        />
      </Routes>
      <Address />
    </MemoryRouter>
  );
}

/** The page, once it is on screen: its heading stands there. */
async function page() {
  await screen.findByRole("heading", { level: 1, name: "Neu bei Freunden" });
  return document.body;
}
/** Leaves the page by its chevron (the same step as system Back). */
const leave = () => userEvent.click(screen.getByRole("button", { name: "Zurück" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setMarkFailure(null);
});

describe("US-QS-18 · US-SOZ-06 the new plants of friends are a tile on Heute (issue 1156)", () => {
  it("US-QS-18 · US-SOZ-06 the tile names the count and opens a layer with friend, species and 'Stand'; the layer has no 'Als gelesen markieren'", async () => {
    const { posts } = server(banner(1));
    render(<Today />);
    await userEvent.click(await screen.findByRole("link", { name: "1 Neu bei Freunden" }));
    const layer = await page();
    expect(
      within(layer).getByRole("heading", { level: 2, name: "Clara · 1\u00a0Pflanze" }),
    ).toBeTruthy();
    expect(within(layer).getByRole("link", { name: "Glücksfeder" })).toBeTruthy();
    expect(layer.textContent).toContain("Stand: 06.10.2026");
    expect(within(layer).queryByRole("button", { name: "Als gelesen markieren" })).toBeNull();
    // Opening marks nothing: the news are marked read when the layer closes (US-SOZ-06, P4-C3).
    expect(posts).toEqual([]);
  });

  it("US-QS-32 · F-0073 the layer says once, in one line, when the news count as read: while something is new, not when only read plants are left", async () => {
    server(banner(1));
    render(<Today />);
    await userEvent.click(await screen.findByRole("link", { name: "1 Neu bei Freunden" }));
    const layer = await page();
    expect(within(layer).getAllByText("Beim Schließen gilt alles als gelesen.")).toHaveLength(1);
    expect(within(layer).queryByRole("button", { name: /gelesen/ })).toBeNull();
    await leave();
    await userEvent.click(await screen.findByRole("link", { name: "0 Neu bei Freunden" }));
    const again = await page();
    expect(again.textContent).toContain("Gerade nichts Neues von Freunden.");
    expect(again.textContent).not.toContain("Beim Schließen");
  });

  it("US-SOZ-06 closing the layer marks what it showed as read, with the asOf of that copy", async () => {
    const { posts } = server(banner(1));
    render(<Today />);
    await userEvent.click(await screen.findByRole("link", { name: "1 Neu bei Freunden" }));
    await page();
    await leave();
    await vi.waitFor(() => expect(posts).toEqual([{ upTo: ASOF }]));
    expect(await screen.findByRole("link", { name: "0 Neu bei Freunden" })).toBeTruthy();
  });

  it("US-SOZ-06 the read plants stay reachable: the tile still opens the layer, which shows them under 'Gelesen'", async () => {
    server(banner(1));
    render(<Today />);
    await userEvent.click(await screen.findByRole("link", { name: "1 Neu bei Freunden" }));
    await page();
    await leave();
    await userEvent.click(await screen.findByRole("link", { name: "0 Neu bei Freunden" }));
    const layer = await page();
    expect(layer.textContent).toContain("Gerade nichts Neues von Freunden.");
    // Without new plants "Gelesen" is the only section, so it is the one shown (US-QS-32).
    expect(within(layer).getByRole("heading", { name: "Gelesen · 1\u00a0Pflanze" })).toBeTruthy();
    expect(within(layer).getByRole("link", { name: /Glücksfeder.*Clara/ })).toBeTruthy();
    expect(within(layer).queryByRole("button", { name: "Als gelesen markieren" })).toBeNull();
  });

  it("US-SOZ-06 leaving Heute with the page still open (an unmount) marks what it showed as read; opening it marks nothing", async () => {
    const { posts } = server(banner(1));
    const view = render(<Today at="/today/news" />);
    const layer = await page();
    await vi.waitFor(() =>
      expect(within(layer).getByRole("link", { name: "Glücksfeder" })).toBeTruthy(),
    );
    expect(posts).toEqual([]);
    view.unmount();
    await vi.waitFor(() => expect(posts).toEqual([{ upTo: ASOF }]));
  });

  it("US-SOZ-06 · US-QS-32 · SG-FEED-01 a refused mark leaves the plants new, says so as an alert in the content of Heute (no toast), and a later close sends again", async () => {
    const { posts } = serverFailingFirstMark(banner(1), "status");
    render(<Today />);
    await userEvent.click(await screen.findByRole("link", { name: "1 Neu bei Freunden" }));
    await page();
    await leave();
    // The page is gone when the mark fails: the alert stands where the keeper is, at the tile (P-10).
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      "Die Neuigkeiten sind nicht als gelesen markiert, sie bleiben neu.",
    );
    expect(alert.closest(".fixed")).toBeNull();
    expect(document.querySelector('[aria-live="assertive"]')).toBeNull();
    expect(posts).toHaveLength(1);
    expect(await screen.findByRole("link", { name: "1 Neu bei Freunden" })).toBeTruthy();
    await userEvent.click(screen.getByRole("link", { name: "1 Neu bei Freunden" }));
    // The page shows the alert too, until a mark works.
    expect((await screen.findByRole("alert")).textContent).toContain("nicht als gelesen markiert");
    await leave();
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toEqual({ upTo: ASOF });
    expect(await screen.findByRole("link", { name: "0 Neu bei Freunden" })).toBeTruthy();
    // The later mark worked: the alert is gone.
    await vi.waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("US-SOZ-06 · SG-FEED-01 the alert of a failed mark can be closed and then stays away", async () => {
    serverFailingFirstMark(banner(1), "status");
    render(<Today />);
    await userEvent.click(await screen.findByRole("link", { name: "1 Neu bei Freunden" }));
    await page();
    await leave();
    await screen.findByRole("alert");
    await userEvent.click(screen.getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-SOZ-06 · SG-FEED-01 a mark that cannot reach the server is caught: an alert in place, the plants stay new, and a later close sends again", async () => {
    const { posts } = serverFailingFirstMark(banner(1), "throw");
    render(<Today />);
    await userEvent.click(await screen.findByRole("link", { name: "1 Neu bei Freunden" }));
    await page();
    await leave();
    expect((await screen.findByRole("alert")).textContent).toContain("nicht als gelesen markiert");
    await userEvent.click(await screen.findByRole("link", { name: "1 Neu bei Freunden" }));
    await page();
    await leave();
    await vi.waitFor(() => expect(posts).toHaveLength(2));
  });

  it("US-SOZ-06 a second close with nothing new marks nothing again", async () => {
    const { posts } = server(banner(1));
    render(<Today />);
    await userEvent.click(await screen.findByRole("link", { name: "1 Neu bei Freunden" }));
    await leave();
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    await userEvent.click(await screen.findByRole("link", { name: "0 Neu bei Freunden" }));
    await leave();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(posts).toHaveLength(1);
  });

  it("US-SOZ-06 offline (FR-SOZ-03) leaving the layer marks nothing: the mark needs a connection", async () => {
    const client = createQueryClient();
    client.setQueryData(["social", "banner"], banner(1), { updatedAt: 0 });
    const posts: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (_url, init) => {
        if (init?.method === "POST") posts.push(init.body);
        throw new TypeError("Failed to fetch");
      }),
    );
    render(
      <QueryClientProvider client={client}>
        <Today />
      </QueryClientProvider>,
    );
    await userEvent.click(await screen.findByRole("link", { name: "1 Neu bei Freunden" }));
    const layer = await page();
    await vi.waitFor(() => expect(layer.textContent).toContain("keine Verbindung"));
    await leave();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(posts).toEqual([]);
  });

  it("US-SOZ-06 with read plants only, the tile stays and counts the new ones: 0", async () => {
    server(banner(0, [CLARA]));
    render(<Today />);
    expect(await screen.findByRole("link", { name: "0 Neu bei Freunden" })).toBeTruthy();
  });

  it("US-SOZ-06 the page at its address with only read plants shows them under 'Gelesen'", async () => {
    server(banner(0, [CLARA]));
    render(<Today at="/today/news" />);
    const layer = await page();
    expect(
      await within(layer).findByRole("heading", { name: "Gelesen · 1\u00a0Pflanze" }),
    ).toBeTruthy();
    expect(screen.getByLabelText("Adresse").textContent).toBe("/today/news");
  });

  it("US-QS-18 · US-SOZ-06 without news there is no tile", async () => {
    server(banner(0));
    render(<Today />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("US-QS-18 F-0103 the page at its address with nothing new shows its empty line and the way to Heute, not a silent fallback", async () => {
    server(banner(0));
    render(<Today at="/today/news" />);
    await page();
    expect(await screen.findByText("Gerade nichts Neues von Freunden.")).toBeTruthy();
    expect(screen.getByLabelText("Adresse").textContent).toBe("/today/news");
    await userEvent.click(screen.getByRole("button", { name: "Zu Heute" }));
    expect(screen.getByLabelText("Adresse").textContent).toBe("/today");
  });

  it("US-QS-18 F-0103 a failed read says so with a retry, and the page keeps its address (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(500, { error: { code: "system.unexpected", text: "raw" } }),
      ),
    );
    render(<Today at="/today/news" />);
    await page();
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    // A failed view is the error state with its own mark, not the empty state (SG-STATE-03).
    const alert = screen.getByRole("alert");
    expect(alert.querySelector("svg.lucide-circle-alert")).not.toBeNull();
    expect(screen.getByLabelText("Adresse").textContent).toBe("/today/news");
  });

  it("US-QS-18 · US-SOZ-12 on Heute the banner leaves the new plants to the tile", async () => {
    server(banner(2));
    render(<FriendsBanner api="http://api" token={token} quiet news={false} />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("region", { name: /Neu bei Freunden/ })).toBeNull();
  });
});

describe("US-QS-32 FR-SOZ-03 'Stand' in the page on Heute: only an older copy says so", () => {
  afterEach(() => {
    vi.useRealTimers();
    setProfileTimeZone(null);
  });

  /** Freezes the clock (Date only) at the given instant, as the banner tests do. */
  const clockAt = (iso: string) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(iso));
  };

  it("US-QS-32 FR-SOZ-03 the page on Heute shows no 'Stand' for a copy read today, and no 'Als gelesen markieren'", async () => {
    setProfileTimeZone("Europe/Berlin");
    clockAt("2026-10-06T10:05:00Z");
    server(banner(1));
    render(<Today />);
    await userEvent.click(await screen.findByRole("link", { name: "1 Neu bei Freunden" }));
    const layer = await page();
    expect(within(layer).getByRole("link", { name: "Glücksfeder" })).toBeTruthy();
    expect(layer.textContent).not.toContain("Stand");
    expect(within(layer).queryByRole("button", { name: "Als gelesen markieren" })).toBeNull();
  });

  it("US-QS-32 FR-SOZ-03 the page on Heute says 'Stand: gestern' for a copy of yesterday", async () => {
    setProfileTimeZone("Europe/Berlin");
    clockAt("2026-10-07T12:00:00Z");
    server(banner(1));
    render(<Today />);
    await userEvent.click(await screen.findByRole("link", { name: "1 Neu bei Freunden" }));
    const layer = await page();
    expect(layer.textContent).toContain("Stand: gestern");
  });
});

/** A stub whose banner answers only when the test releases it, so the layer is seen while it loads (US-QS-32). */
function gatedServer(initial: unknown) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path !== "/feed/banner") return response(404, {});
      await gate;
      return response(200, initial);
    }),
  );
  return { release };
}

/** The page on its own route, so following a row (a link to a friend's collection) unmounts it, as the app does. */
function Routed() {
  return (
    <MemoryRouter initialEntries={["/today/news"]}>
      <Routes>
        <Route path="/today/news" element={<FriendsNewsPage api="http://api" token={token} />} />
        <Route path="/friends/:friendId" element={<p>Sammlung von Clara</p>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("US-QS-32 the page on Heute is flat grouped rows: one section per friend, rows per species (issue 2198)", () => {
  it("US-QS-15 · US-QS-32 · SG-LIST-06 every friend is a section with the count of its plants, a row per species, 'N ×' for more than one plant", async () => {
    server(twoFriends());
    render(<Today />);
    await userEvent.click(await screen.findByRole("link", { name: "4 Neu bei Freunden" }));
    const layer = await page();
    // No choice hides a friend: both sections stand in the one list, each under its own heading (SG-LIST-08).
    const clara = within(layer).getByRole("region", { name: "Clara · 3\u00a0Pflanzen" });
    const lars = within(layer).getByRole("region", { name: "Lars · 1\u00a0Pflanze" });
    expect(within(clara).getByRole("link", { name: "Glücksfeder 2 ×" })).toBeTruthy();
    expect(within(clara).getByRole("link", { name: "Epipremnum aureum" })).toBeTruthy();
    expect(within(clara).queryByRole("link", { name: /Monstera/ })).toBeNull();
    expect(within(lars).getByRole("link", { name: "Monstera deliciosa" })).toBeTruthy();
    expect(within(lars).queryByRole("link", { name: /Glücksfeder/ })).toBeNull();
    expect(
      within(layer).getByRole("heading", { level: 2, name: "Lars · 1\u00a0Pflanze" }),
    ).toBeTruthy();
  });

  it("US-QS-15 · US-QS-32 the sections keep the order of the banner, and 'Gelesen' comes last with the friend's name in its rows", async () => {
    server(twoFriends([LARS]));
    render(<Today />);
    await userEvent.click(await screen.findByRole("link", { name: "4 Neu bei Freunden" }));
    const layer = await page();
    // There are no chips above the sections (SG-LIST-06, issue 2784): the headings are the way through the list.
    expect(within(layer).queryByRole("group", { name: "Zur Gruppe springen" })).toBeNull();
    expect(
      within(layer)
        .getAllByRole("heading", { level: 2 })
        .map((h) => h.textContent),
    ).toEqual(["Clara · 3\u00a0Pflanzen", "Lars · 1\u00a0Pflanze", "Gelesen · 1\u00a0Pflanze"]);
    const read = within(layer).getByRole("region", { name: "Gelesen · 1\u00a0Pflanze" });
    expect(within(read).getByRole("link", { name: /Monstera deliciosa.*Lars/ })).toBeTruthy();
    expect(within(read).queryByRole("link", { name: /Glücksfeder/ })).toBeNull();
  });

  it("US-QS-15 · US-QS-32 the address stays on the page, and leaving it marks what it showed, so the next visit starts at the first section", async () => {
    const { posts } = server(twoFriends());
    render(<Today />);
    await userEvent.click(await screen.findByRole("link", { name: "4 Neu bei Freunden" }));
    const layer = await page();
    expect(within(layer).getByRole("heading", { name: "Lars · 1\u00a0Pflanze" })).toBeTruthy();
    expect(screen.getByLabelText("Adresse").textContent).toBe("/today/news");
    await leave();
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(screen.getByLabelText("Adresse").textContent).toBe("/today");
    await userEvent.click(await screen.findByRole("link", { name: "0 Neu bei Freunden" }));
    const again = await page();
    expect(
      await within(again).findByRole("heading", { name: "Gelesen · 4\u00a0Pflanzen" }),
    ).toBeTruthy();
  });

  it("US-QS-32 · US-SOZ-06 a row links to the friend's collection, and following it marks what the layer showed as read, once", async () => {
    const { posts } = server(banner(1));
    render(<Routed />);
    const link = await screen.findByRole("link", { name: "Glücksfeder" });
    expect(link.getAttribute("href")).toBe("/friends/f1");
    await userEvent.click(link);
    expect(await screen.findByText("Sammlung von Clara")).toBeTruthy();
    await vi.waitFor(() => expect(posts).toEqual([{ upTo: ASOF }]));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(posts).toHaveLength(1);
  });

  it("US-QS-32 while the banner loads, the page shows a hidden skeleton of its final shape, and it goes when the banner arrives", async () => {
    const { release } = gatedServer(twoFriends());
    render(<Today at="/today/news" />);
    const layer = await page();
    await vi.waitFor(() => expect(layer.querySelector("[data-news-skeleton]")).not.toBeNull());
    expect(layer.querySelector("[data-news-skeleton]")?.getAttribute("aria-hidden")).toBe("true");
    expect(within(layer).queryByRole("link")).toBeNull();
    release();
    await within(layer).findByRole("link", { name: "Glücksfeder 2 ×" });
    expect(layer.querySelector("[data-news-skeleton]")).toBeNull();
  });
});

describe("NFR-12 Heute asks for the news of friends once on a cold start (issue 1291)", () => {
  const bannerReads = () =>
    vi.mocked(fetch).mock.calls.filter(([url]) => new URL(String(url)).pathname === "/feed/banner")
      .length;

  /** The page mounts first (a wide window holds it beside the overview); the tile follows when its chunk has loaded, after the answer is there. */
  function ColdStart({
    client,
    tile,
    open = true,
  }: {
    client: QueryClient;
    tile: boolean;
    open?: boolean;
  }) {
    return (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/today/news"]}>
          <Routes>
            <Route
              path="/today/*"
              element={
                <>
                  {open && <FriendsNewsPage api="http://api" token={token} />}
                  {tile && (
                    <FriendsNewsTile
                      api="http://api"
                      token={token}
                      tile={(n, label, section) => (
                        <Link to={`/today/${section}`}>
                          {n} {label}
                        </Link>
                      )}
                    />
                  )}
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
  }

  async function layerAnswered(client: QueryClient) {
    const view = render(<ColdStart client={client} tile={false} />);
    await vi.waitFor(() => expect(client.getQueryData(["social", "banner"])).toBeDefined());
    return view;
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it("NFR-12 a tile that mounts after the answer of the layer reads the same copy, one request", async () => {
    server(banner(1));
    const client = createQueryClient();
    const view = await layerAnswered(client);
    view.rerender(<ColdStart client={client} tile />);
    await screen.findByRole("link", { name: "1 Neu bei Freunden" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(bannerReads()).toBe(1);
  });

  it("NFR-12 · US-SOZ-06 leaving the page after its news reads the banner again at once, so the mark shows", async () => {
    server(banner(1));
    const client = createQueryClient();
    const view = await layerAnswered(client);
    view.rerender(<ColdStart client={client} tile />);
    await screen.findByRole("link", { name: "1 Neu bei Freunden" });
    // The page closes (the chevron, system Back): it marks what it showed, and the banner is read again.
    view.rerender(<ColdStart client={client} tile open={false} />);
    await vi.waitFor(() => expect(bannerReads()).toBe(2));
    expect(await screen.findByRole("link", { name: "0 Neu bei Freunden" })).toBeTruthy();
  });

  it("NFR-12 · US-SOZ-06 coming back after the window asks again, so new plants of friends show", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Only read plants: leaving the page marks nothing and reads nothing again, so the count is the window's alone.
    server(banner(0, [CLARA]));
    const client = createQueryClient();
    const view = await layerAnswered(client);
    view.unmount();
    vi.setSystemTime(Date.now() + SCREEN_STALE_TIME + 1);
    render(<ColdStart client={client} tile open={false} />);
    await vi.waitFor(() => expect(bannerReads()).toBe(2));
  });
});

describe("US-QS-32 the rows of the page on Heute keep their height at 200 % text (issue 2293)", () => {
  it("US-QS-32 the plant rows of the layer never shrink below their content, so a squeezed fit list cannot collapse them (issue 2293)", async () => {
    server(twoFriends());
    render(<Today at="/today/news" />);
    const layer = await page();
    const lists = await within(layer).findAllByRole("grid", { name: "Neuigkeiten" });
    expect(lists).toHaveLength(2);
    // A squeezed list must not collapse a clipped row to its borders: every row keeps its content (issue 2293, as issue 2272).
    // The list gives each of its rows that rule (issue 2315), so it needs no rule of its own.
    const rows = lists.flatMap((list) => within(list).getAllByRole("row"));
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row.classList.contains("shrink-0")).toBe(true);
  });
});
