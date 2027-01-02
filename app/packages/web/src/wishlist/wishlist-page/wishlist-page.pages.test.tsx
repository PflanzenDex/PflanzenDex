// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { byTextContent } from "@/shared/testing/by-text-content";
import { releaseSheetExits } from "@/shared/testing/sheet-exit";
import { classesOf, hasOwnBorder, isFilled, isPlain, isTinted } from "@/shared/ui/button.roles";
import { WishlistPage } from "./wishlist-page";
import {
  NONE_BOUGHT,
  NONE_DISCARDED,
  candidate,
  fakeServer,
  fallback,
  list,
  response,
  token,
  view,
  withoutZone,
} from "./wishlist-page.test-helpers";

// US-QS-32 (F-0163, F-0164, F-0166, F-0167, Q-109): the page of a wish and the pages "Gekauft" and "Verworfen" are pushed
// pages on the wishlist; the writes of the wish page leave to the list, where a discarded wish keeps its place with an undo.
afterEach(() => {
  releaseSheetExits();
  cleanup();
  vi.unstubAllGlobals();
});

const page = () => <WishlistPage api="http://api" token={token} />;
const WISH = "/collection/wish/w1";
const posts = (f: ReturnType<typeof vi.fn<typeof fetch>>) =>
  f.mock.calls.filter(([, init]) => init?.method === "POST");

describe("US-QS-32 · F-0163 the page of a wish", () => {
  it("US-QS-32 · F-0163 the address of a wish shows its page with the facts, and the list is not shown", async () => {
    fakeServer(list([candidate()]));
    view(page(), WISH);
    expect(await screen.findByRole("heading", { level: 1, name: "Korbmarante" })).toBeTruthy();
    expect(screen.getByText("Rang 1 von 1")).toBeTruthy();
    expect(screen.getByText("Zone 3 — 1 Pflanze")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gekauft" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Wunsch verwerfen" })).toBeTruthy();
    expect(screen.queryByRole("grid", { name: "Offene Kandidaten" })).toBeNull();
  });

  it("US-QS-32 · F-0163 · P-09 the page of a wish that is not open says so and leads back to the wishlist", async () => {
    fakeServer(list([candidate()]));
    view(page(), "/collection/wish/gone");
    expect(
      await screen.findByRole("heading", { name: "Dieser Wunsch ist nicht offen" }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zur Wunschliste" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
  });

  it("US-QS-32 · F-0163 the way back to the wishes is a labelled chevron", async () => {
    fakeServer(list([candidate()]));
    view(page(), WISH);
    await userEvent.click(await screen.findByRole("button", { name: "Zurück zur Sammlung" }));
    expect(await screen.findByRole("grid", { name: "Offene Kandidaten" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "Korbmarante" })).toBeNull();
  });
});

describe("US-WUN-03 · US-QS-32 'Gekauft' on the page of the wish", () => {
  const BOUGHT_HINT = {
    text: "„Korbmarante (Calathea orbifolia)“ ist als gekauft vermerkt. Der Wunsch steht nicht mehr in der Wunschliste, sondern unter „Gekauft“.",
    nextAction: "Lege die Pflanze jetzt als Pflanze in deiner Sammlung an.",
  };
  const historyOf = (titles: string[]) => ({
    bought: titles.map((title, i) => ({
      id: `b${i}`,
      name: title,
      title,
      german: null,
      image: null,
      specimenId: null,
    })),
    hint: {
      text: `${titles.length} Wünsche sind als gekauft vermerkt.`,
      nextAction: "Fehlt eine dieser Pflanzen noch in deiner Sammlung, lege sie dort an.",
    },
  });

  /** A server that moves the wish from the list into the history on "buy", or refuses with `refusal`. */
  function buyServer(refusal?: { status: number; code: string }) {
    let bought = false;
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/wishes/candidates")
        return response(200, bought ? list([]) : list([candidate()]));
      if (path === "/wishes/bought")
        return response(
          200,
          bought ? historyOf(["Korbmarante (Calathea orbifolia)"]) : NONE_BOUGHT,
        );
      if (path === "/wishes/w1/buy" && init?.method === "POST") {
        if (refusal)
          return response(refusal.status, {
            error: { code: refusal.code, text: "roh vom Server" },
          });
        bought = true;
        return response(200, { changed: true, wish: { id: "w1" }, hint: BOUGHT_HINT });
      }
      return fallback(url);
    });
    vi.stubGlobal("fetch", fetchFn);
    return fetchFn;
  }

  it("US-WUN-03 · F-0164 'Gekauft' sends the purchase with a repeat-guard key, leaves to the list and keeps the wish under 'Gekauft'", async () => {
    const fetchFn = buyServer();
    view(page(), WISH);
    await userEvent.click(await screen.findByRole("button", { name: "Gekauft" }));
    const done = await screen.findByText(byTextContent(BOUGHT_HINT.text));
    expect((done.closest('[role="status"]') as HTMLElement).textContent).toContain(
      BOUGHT_HINT.nextAction,
    );
    const sent = posts(fetchFn);
    expect(sent).toHaveLength(1);
    expect(new Headers(sent[0]?.[1]?.headers).get("Idempotency-Key")).toBeTruthy();
    // The page left to the list, which is empty now and says so (F-0165).
    expect(await screen.findByRole("heading", { name: "Noch keine Wünsche" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "Korbmarante" })).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Gekauft (1)" }));
    const history = await screen.findByRole("grid", { name: "Gekaufte Wünsche" });
    expect(within(history).getByText("Korbmarante (Calathea orbifolia)")).toBeTruthy();
  });

  it("US-WUN-03 a refusal shows the German text of its code, never the raw server text, and the page stays (P-10)", async () => {
    buyServer({ status: 409, code: "wish.not_open" });
    view(page(), WISH);
    await userEvent.click(await screen.findByRole("button", { name: "Gekauft" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("nicht mehr offen");
    expect(alert.textContent).not.toContain("roh vom Server");
    expect(screen.getByRole("heading", { level: 1, name: "Korbmarante" })).toBeTruthy();
  });

  it("US-WUN-03 · DS-50 'Gekauft' is disabled while the write runs, so a double tap writes once", async () => {
    let release: (r: Response) => void = () => {};
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/wishes/candidates") return response(200, list([candidate()]));
      if (path === "/wishes/bought") return response(200, NONE_BOUGHT);
      if (init?.method === "POST") return new Promise<Response>((resolve) => (release = resolve));
      return fallback(url);
    });
    vi.stubGlobal("fetch", fetchFn);
    view(page(), WISH);
    const button = (await screen.findByRole("button", { name: "Gekauft" })) as HTMLButtonElement;
    await userEvent.click(button);
    await vi.waitFor(() => expect(button.getAttribute("aria-busy")).toBe("true"));
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
    await userEvent.click(button);
    release(
      new Response(JSON.stringify({ changed: true, wish: { id: "w1" }, hint: BOUGHT_HINT }), {
        status: 200,
      }),
    );
    await screen.findByText(byTextContent(BOUGHT_HINT.text));
    expect(posts(fetchFn)).toHaveLength(1);
  });
});

describe("US-WUN-05 · US-QS-32 'Wunsch verwerfen' and its undo in place", () => {
  const HINT = { text: "Der Wunsch ist verworfen.", nextAction: "Prüfe die Wunschliste." };

  /** A server where a discard takes the wish out of the list and a reopen puts it back. */
  function discardServer() {
    let open = true;
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/wishes/candidates")
        return response(200, open ? list([candidate()]) : list([]));
      if (path === "/wishes/bought") return response(200, NONE_BOUGHT);
      if (path === "/wishes/w1/discard" && init?.method === "POST") {
        open = false;
        return response(200, { changed: true, wish: { id: "w1" }, hint: HINT });
      }
      if (path === "/wishes/w1/reopen" && init?.method === "POST") {
        open = true;
        return response(200, { changed: true, wish: { id: "w1" }, hint: HINT });
      }
      return fallback(url);
    });
    vi.stubGlobal("fetch", fetchFn);
    return fetchFn;
  }

  it("US-WUN-05 · US-QS-32 discards at once, leaves to the list, and the row stays as 'verworfen · Rückgängig'", async () => {
    const fetchFn = discardServer();
    view(page(), WISH);
    await userEvent.click(await screen.findByRole("button", { name: "Wunsch verwerfen" }));
    expect(await screen.findByText(/Wunsch „Korbmarante“ verworfen/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Rückgängig/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "Korbmarante" })).toBeNull();
    const sent = posts(fetchFn);
    expect(sent).toHaveLength(1);
    expect(String(sent[0]?.[0])).toBe("http://api/wishes/w1/discard");
    expect(new Headers(sent[0]?.[1]?.headers).get("Idempotency-Key")).toBeTruthy();
    // No question comes first (SG-FEED-03): the undo is the safety net.
    expect(screen.queryByText(/Wirklich/)).toBeNull();
  });

  it("US-WUN-05 · SG-FEED-03 'Rückgängig' opens the wish again and its row comes back", async () => {
    const fetchFn = discardServer();
    view(page(), WISH);
    await userEvent.click(await screen.findByRole("button", { name: "Wunsch verwerfen" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Rückgängig/ }));
    expect(await screen.findByRole("link", { name: /Korbmarante/ })).toBeTruthy();
    expect(screen.queryByText(/verworfen/)).toBeNull();
    expect(posts(fetchFn).map(([url]) => String(url))).toEqual([
      "http://api/wishes/w1/discard",
      "http://api/wishes/w1/reopen",
    ]);
  });

  it("US-WUN-05 · P-10 a refused discard keeps the page and says why in German", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        const path = new URL(String(url)).pathname;
        if (path === "/wishes/candidates") return response(200, list([candidate()]));
        if (path === "/wishes/w1/discard" && init?.method === "POST")
          return response(409, { error: { code: "wish.not_open", text: "roh vom Server" } });
        return fallback(url);
      }),
    );
    view(page(), WISH);
    await userEvent.click(await screen.findByRole("button", { name: "Wunsch verwerfen" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("roh vom Server");
    expect(screen.getByRole("heading", { level: 1, name: "Korbmarante" })).toBeTruthy();
  });
});

describe("US-QS-32 · Q-109 'Gekauft' and 'Verworfen' are pages from the menu 'Mehr'", () => {
  const stub = (bought: unknown = NONE_BOUGHT, discarded: unknown = NONE_DISCARDED) =>
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const path = new URL(String(url)).pathname;
        if (path === "/wishes/candidates") return response(200, list([candidate()]));
        if (path === "/wishes/bought") return response(200, bought);
        if (path === "/wishes/discarded") return response(200, discarded);
        return fallback(url);
      }),
    );

  it("US-QS-32 · Q-109 both entries name their count and stay while the list is empty", async () => {
    stub();
    view(page());
    const more = await screen.findByRole("button", { name: "Mehr" });
    await waitFor(() => expect((more as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(more);
    const menu = await screen.findByRole("menu", { name: "Mehr" });
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Gekauft (0)", "Verworfen (0)"]);
  });

  it("US-QS-32 · Q-109 · P-09 'Gekauft' opens a page with its own heading and says what to do next while it is empty", async () => {
    stub();
    view(page());
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Gekauft (0)" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Gekauft" })).toBeTruthy();
    expect(screen.getByText(/Noch kein Wunsch ist als gekauft vermerkt\./)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    // The chevron leads back to the wishes.
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(await screen.findByRole("grid", { name: "Offene Kandidaten" })).toBeTruthy();
  });

  it("US-QS-32 · Q-109 'Verworfen' opens its own page, empty as well", async () => {
    stub();
    view(page());
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Verworfen (0)" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Verworfen" })).toBeTruthy();
    expect(screen.getByText(/Kein Wunsch ist verworfen\./)).toBeTruthy();
  });

  it("US-QS-32 · Q-109 the address of a page opens it directly, and a discarded wish can be opened again", async () => {
    const discarded = {
      discarded: [{ id: "d1", name: "Hoya", title: "Hoya", german: null, image: null }],
      hint: { text: "1 Wunsch ist verworfen.", nextAction: "Öffne ihn wieder." },
    };
    stub(NONE_BOUGHT, discarded);
    view(page(), "/collection?view=wishlist&list=discarded");
    const history = await screen.findByRole("grid", { name: "Verworfene Wünsche" });
    expect(within(history).getByText("Hoya")).toBeTruthy();
    expect(within(history).getByRole("button", { name: /Wieder offen/ })).toBeTruthy();
  });

  it("US-QS-32 · Q-109 a list name that is none leads to the list of the wishes", async () => {
    stub();
    view(page(), "/collection?view=wishlist&list=other");
    expect(await screen.findByRole("grid", { name: "Offene Kandidaten" })).toBeTruthy();
  });
});

describe("FR-WUN-06 #303 · US-QS-32 repair of duplicate wish names on the page of the wish", () => {
  const HINT = {
    text: "Diese Wünsche heißen gleich wie ein anderer: umbenennen oder zusammenführen.",
    nextAction: "Benenne jeden dieser Wünsche um oder lösche ihn.",
  };
  const cafe = candidate({
    id: "w9",
    name: "Cafe",
    german: null,
    title: "Cafe",
    image: null,
    reasoning: null,
  });
  const withDuplicates = () =>
    list([candidate(), cafe], {
      duplicates: [{ id: "w9", name: "Cafe", german: null, title: "Cafe" }],
      duplicateHint: HINT,
    });

  /**
   * Serves the list with one duplicate until a repair succeeds; then the wish is renamed (its page stays) or, after "Löschen",
   * gone. Or refuses with `refusal`.
   */
  function repairServer(refusal?: { status: number; code: string }) {
    let fixed: "renamed" | "removed" | null = null;
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/wishes/candidates")
        return response(
          200,
          fixed === "renamed"
            ? list([candidate(), { ...cafe, name: "Cafe au lait", title: "Cafe au lait" }])
            : fixed === "removed"
              ? list([candidate()])
              : withDuplicates(),
        );
      if (init?.method === "POST" && /^\/wishes\/w9\/(rename|remove-duplicate)$/.test(path)) {
        if (refusal)
          return response(refusal.status, {
            error: { code: refusal.code, text: "roh vom Server" },
          });
        fixed = path.endsWith("/rename") ? "renamed" : "removed";
        return response(200, {
          wish: { id: "w9", name: "Cafe au lait" },
          removed: { id: "w9" },
          hint: { text: "Der Wunsch heißt jetzt „Cafe au lait“.", nextAction: "Prüfe weitere." },
        });
      }
      return fallback(url);
    });
    vi.stubGlobal("fetch", fetchFn);
    return fetchFn;
  }
  const DUP = "/collection/wish/w9";

  it("US-QS-32 · FR-WUN-06 the row says 'doppelter Name'; the page shows the hint and the actions", async () => {
    repairServer();
    view(page());
    const rows = await screen.findAllByRole("row");
    expect(rows.some((r) => (r.textContent ?? "").includes("doppelter Name"))).toBe(true);
    cleanup();
    repairServer();
    view(page(), DUP);
    const section = await screen.findByRole("region", { name: "Doppelter Name" });
    expect(within(section).getByText(HINT.text)).toBeTruthy();
    expect(within(section).getByText(HINT.nextAction)).toBeTruthy();
    expect(within(section).getByLabelText("Neuer Name für Cafe")).toBeTruthy();
    expect(within(section).getByRole("button", { name: "Umbenennen: Cafe" })).toBeTruthy();
    expect(within(section).getByRole("button", { name: "Löschen: Cafe" })).toBeTruthy();
  });

  it("US-QS-32 · FR-WUN-06 a wish that is no duplicate has no such section", async () => {
    repairServer();
    view(page(), WISH);
    await screen.findByRole("heading", { level: 1, name: "Korbmarante" });
    expect(screen.queryByRole("region", { name: "Doppelter Name" })).toBeNull();
  });

  it("US-QS-32 · SG-BTN-03 'Umbenennen' is tinted, 'Löschen' is red plain, and the question has a red filled 'Löschen' and a plain 'Abbrechen'", async () => {
    repairServer();
    view(page(), DUP);
    const rename = await screen.findByRole("button", { name: "Umbenennen: Cafe" });
    const remove = screen.getByRole("button", { name: "Löschen: Cafe" });
    expect(isTinted(rename)).toBe(true);
    expect(isFilled(rename)).toBe(false);
    expect(classesOf(remove)).toContain("text-destructive");
    expect(classesOf(remove).some((c) => /^bg-/.test(c))).toBe(false);
    expect(hasOwnBorder(remove)).toBe(false);
    await userEvent.click(remove);
    expect(classesOf(screen.getByRole("button", { name: "Löschen: Cafe" }))).toContain(
      "bg-destructive",
    );
    const cancel = screen.getByRole("button", { name: "Abbrechen" });
    expect(isPlain(cancel)).toBe(true);
    expect(hasOwnBorder(cancel)).toBe(false);
  });

  it("FR-WUN-06 #303 rename sends the new name with a repeat-guard key and the note goes away", async () => {
    const f = repairServer();
    view(page(), DUP);
    const field = await screen.findByLabelText("Neuer Name für Cafe");
    await userEvent.clear(field);
    await userEvent.type(field, "Cafe au lait");
    await userEvent.click(screen.getByRole("button", { name: "Umbenennen: Cafe" }));
    await screen.findByText(/heißt jetzt/);
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Doppelter Name" })).toBeNull(),
    );
    expect(posts(f)).toHaveLength(1);
    const [url, init] = posts(f)[0] ?? [];
    expect(String(url)).toBe("http://api/wishes/w9/rename");
    expect(JSON.parse(String(init?.body))).toEqual({ name: "Cafe au lait" });
    expect(new Headers(init?.headers).get("Idempotency-Key")).toBeTruthy();
  });

  it("FR-WUN-06 #303 a blank name sends nothing and says so", async () => {
    const f = repairServer();
    view(page(), DUP);
    const field = await screen.findByLabelText("Neuer Name für Cafe");
    await userEvent.clear(field);
    await userEvent.click(screen.getByRole("button", { name: "Umbenennen: Cafe" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Name");
    expect(posts(f)).toHaveLength(0);
  });

  it("FR-WUN-06 #303 a taken name shows the German text of its code, never the raw server text (P-10)", async () => {
    repairServer({ status: 409, code: "wish.name_taken" });
    view(page(), DUP);
    await userEvent.click(await screen.findByRole("button", { name: "Umbenennen: Cafe" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Einen Wunsch mit diesem Namen gibt es schon");
    expect(alert.textContent).not.toContain("roh vom Server");
    expect(screen.getByRole("region", { name: "Doppelter Name" })).toBeTruthy();
  });

  it("FR-WUN-06 #303 delete asks first and sends nothing until it is confirmed", async () => {
    const f = repairServer();
    view(page(), DUP);
    await userEvent.click(await screen.findByRole("button", { name: "Löschen: Cafe" }));
    expect(screen.getByText(/Wirklich löschen/)).toBeTruthy();
    expect(posts(f)).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByText(/Wirklich löschen/)).toBeNull();
    expect(posts(f)).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Löschen: Cafe" }));
    await userEvent.click(screen.getByRole("button", { name: "Löschen: Cafe" }));
    await vi.waitFor(() => expect(posts(f)).toHaveLength(1));
    expect(String(posts(f)[0]?.[0])).toBe("http://api/wishes/w9/remove-duplicate");
    // The wish is gone, and its page still says what happened (P-10).
    expect(await screen.findByText(/heißt jetzt/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Dieser Wunsch ist nicht offen" })).toBeTruthy();
  });

  it("FR-WUN-06 #303 · DS-50 the actions wait while a write runs, so a double tap writes once", async () => {
    let release: (r: Response) => void = () => {};
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/wishes/candidates") return response(200, withDuplicates());
      if (init?.method === "POST") return new Promise<Response>((resolve) => (release = resolve));
      return fallback(url);
    });
    vi.stubGlobal("fetch", fetchFn);
    view(page(), DUP);
    const button = (await screen.findByRole("button", {
      name: "Umbenennen: Cafe",
    })) as HTMLButtonElement;
    await userEvent.click(button);
    await vi.waitFor(() => expect(button.getAttribute("aria-busy")).toBe("true"));
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
    await userEvent.click(button);
    release(
      new Response(JSON.stringify({ wish: {}, hint: { text: "ok", nextAction: "" } }), {
        status: 200,
      }),
    );
    await vi.waitFor(() => expect(posts(fetchFn)).toHaveLength(1));
  });
});

describe("US-WUN-01 · US-QS-32 the zone row of the wish page changes the target zone", () => {
  const HINT = {
    text: "„Korbmarante“ hat jetzt eine neue Ziel-Lichtzone.",
    nextAction: "Die Wunschliste ordnet den Wunsch jetzt nach dieser Zone ein.",
  };
  const inZone2 = candidate({
    zone: { id: "z2", name: "Zone 2" },
    stock: 3,
    zoneText: "Zone 2 · 3 Pflanzen",
    priority: { kind: "other", text: "Hier stehen schon 3 Pflanzen." },
  });
  const zoneSelect = () => screen.findByRole("combobox", { name: "Ziel-Lichtzone" });

  /** A server whose wish moves to `after` once the zone is posted, or whose post is refused with `refusal`. */
  function zoneServer(after: unknown, refusal?: { status: number; code: string }) {
    let moved = false;
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/wishes/candidates") return response(200, list([moved ? after : candidate()]));
      if (path === "/wishes/w1/zone" && init?.method === "POST") {
        if (refusal)
          return response(refusal.status, {
            error: { code: refusal.code, text: "roh vom Server" },
          });
        moved = true;
        return response(200, { changed: true, wish: { id: "w1" }, hint: HINT });
      }
      return fallback(url);
    });
    vi.stubGlobal("fetch", fetchFn);
    return fetchFn;
  }

  it("US-WUN-01 · US-QS-32 the zone row shows the zone of the wish and offers 'unbekannt' and the zones with their stock", async () => {
    zoneServer(inZone2);
    view(page(), WISH);
    const select = (await zoneSelect()) as HTMLSelectElement;
    expect(select.value).toBe("z3");
    expect(
      within(select)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["unbekannt", "Zone 2 — 3 Pflanzen", "Zone 3 — 1 Pflanze"]);
  });

  it("US-WUN-01 · US-QS-32 · US-QS-03 a pick posts the zone once with a repeat-guard key, says what happened, and the page shows the new zone and rank", async () => {
    const fetchFn = zoneServer(inZone2);
    view(page(), WISH);
    const select = await zoneSelect();
    await userEvent.selectOptions(select, "z2");
    const done = await screen.findByText(HINT.text);
    expect((done.closest('[role="status"]') as HTMLElement).textContent).toContain(HINT.nextAction);
    // A select changes nothing but its setting: the focus stays on it (WCAG 3.2.2, US-QS-08), the hint does not take it.
    expect(document.activeElement).toBe(select);
    const sent = posts(fetchFn);
    expect(sent).toHaveLength(1);
    expect(String(sent[0]?.[0])).toBe("http://api/wishes/w1/zone");
    expect(JSON.parse(String(sent[0]?.[1]?.body))).toEqual({ targetZoneId: "z2" });
    expect(new Headers(sent[0]?.[1]?.headers).get("Idempotency-Key")).toBeTruthy();
    await vi.waitFor(() => expect(screen.getByText("Hier stehen schon 3 Pflanzen.")).toBeTruthy());
    expect((await zoneSelect()) as HTMLSelectElement).toHaveProperty("value", "z2");
    expect(screen.getByRole("heading", { level: 1, name: "Korbmarante" })).toBeTruthy();
  });

  it("US-WUN-01 · P-08 'unbekannt' clears the zone: the wish loses its rank and says it does not count", async () => {
    const fetchFn = zoneServer(withoutZone("w1", "Calathea orbifolia"));
    view(page(), WISH);
    expect(await screen.findByText("Rang 1 von 1")).toBeTruthy();
    await userEvent.selectOptions(await zoneSelect(), "");
    await vi.waitFor(() => expect(screen.queryByText(/^Rang /)).toBeNull());
    expect(JSON.parse(String(posts(fetchFn)[0]?.[1]?.body))).toEqual({ targetZoneId: null });
    expect(screen.getByText("Ohne Zone zählt der Wunsch nicht mit.")).toBeTruthy();
  });

  it("US-WUN-01 · P-10 a refusal shows the German text of its code, never the raw text, and the select shows the stored zone again", async () => {
    zoneServer(inZone2, { status: 409, code: "wish.not_open_for_zone" });
    view(page(), WISH);
    await userEvent.selectOptions(await zoneSelect(), "z2");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("gekauft oder verworfen");
    expect(alert.textContent).not.toContain("roh vom Server");
    await vi.waitFor(() =>
      expect(
        (screen.getByRole("combobox", { name: "Ziel-Lichtzone" }) as HTMLSelectElement).value,
      ).toBe("z3"),
    );
    expect(screen.getByRole("heading", { level: 1, name: "Korbmarante" })).toBeTruthy();
  });

  it("US-WUN-01 · DS-50 the zone row is inactive while a write runs, so a second pick writes nothing more", async () => {
    let release: (r: Response) => void = () => {};
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/wishes/candidates") return response(200, list([candidate()]));
      if (init?.method === "POST") return new Promise<Response>((resolve) => (release = resolve));
      return fallback(url);
    });
    vi.stubGlobal("fetch", fetchFn);
    view(page(), WISH);
    const select = (await zoneSelect()) as HTMLSelectElement;
    await userEvent.selectOptions(select, "z2");
    await vi.waitFor(() => expect(select.getAttribute("aria-disabled")).toBe("true"));
    await userEvent.selectOptions(select, "");
    release(
      new Response(JSON.stringify({ changed: true, wish: { id: "w1" }, hint: HINT }), {
        status: 200,
      }),
    );
    await screen.findByText(HINT.text);
    expect(posts(fetchFn)).toHaveLength(1);
  });
});
