// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "../../../collection/specimens/tests/plants-test-helpers";
import { forgetFriendCode, keepFriendLink } from "@/shared/platform/browser/friend-link";
import { recentSearchesKey } from "@/shared/platform/browser/recent-searches/forget-recent-searches";
import { writeRecentSearches } from "@/shared/platform/browser/recent-searches/recent-searches";

// The sign-in service is a foreign system: UserManager is replaced, app and modules run for real.
const mgr = vi.hoisted(() => ({
  getUser: vi.fn(),
  removeUser: vi.fn(async () => undefined),
  signinRedirect: vi.fn(async () => undefined),
  signoutRedirect: vi.fn(async () => undefined),
}));
// The destination pages preload when the browser is idle (issue 1645), and jsdom has no idle moment: its fallback timer
// would import the pages of every destination inside whichever test runs past it. This file observes navigation, not
// preloading, so the idle schedule is switched off here, as focus-preload.test.tsx does for ResponsiveModal. The preload
// itself is covered by routes.test.tsx and preload.test.ts; a link still preloads its page when it is pressed.
vi.mock("@/shared/platform/routing/lazy-page/preload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/platform/routing/lazy-page/preload")>()),
  preloadWhenIdle: () => () => undefined,
}));
vi.mock("oidc-client-ts", () => ({
  WebStorageStateStore: vi.fn(),
  UserManager: class {
    settings = { authority: "http://auth/realm" };
    // A detour to the sign-in service loads its metadata before it writes the history (issue 3245).
    metadataService = { getMetadata: async () => ({}) };
    events = {
      addUserSignedOut: () => undefined,
      removeUserSignedOut: () => undefined,
      addSilentRenewError: () => undefined,
      removeSilentRenewError: () => undefined,
    };
    getUser = mgr.getUser;
    removeUser = mgr.removeUser;
    signinRedirect = mgr.signinRedirect;
    // The sign-in manager of the app wraps this method for the shared renewal (issue 2274, api/renewal.ts).
    signinSilent = vi.fn(async () => undefined);
    signoutRedirect = mgr.signoutRedirect;
  },
}));

import { BrowserRouter, MemoryRouter } from "react-router";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { UNDO_MS } from "@/shared/feedback/undo-row/use-undo";
import { App } from "./app";
import { MOTION_STORAGE_KEY, restoreMotion } from "@/shared/platform/device/motion/motion-setting";
import { EMPTY_DISTRIBUTION } from "../../../collection/insights/distribution-test-helpers";
import {
  answerCardRead,
  NO_CARDS_PAGE,
  NO_CARDS_SUMMARY,
} from "../../../collection/specimens/tests/cards-fake";
import { pokedexReadAnswer } from "../../../pokedex/pokedex-page/pokedex-reads-fake";

/**
 * The keeper the mocked sign-in service returns, with the account (`sub`) a real sign-in carries: a tab checks every read and
 * write against it and the stored copy of the sign-in library (US-QS-07, P-04). The stored copy has no `expires_at`, so the
 * start's guess of a signed-in device ignores it.
 */
const KEEPER = { access_token: "tok", expired: false, profile: { sub: "keeper" } };
const KEEPER_KEY = "oidc.user:http://auth/realm:pflanzendex-web";

/** The app runs inside a router; a memory router stands for the address bar. */
const renderApp = (path = "/") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

/** The main navigation of the shared shell: the header row lists every destination as a link (DS-25). */
const header = () => within(screen.getByRole("navigation", { name: "Hauptnavigation" }));
const tab = (name: string) => header().getByRole("link", { name });
/** "Heute" is the home screen (US-QS-16): the brand link leads there and its entry is the current one. */
const expectHeute = () => {
  expect(header().getByRole("link", { name: "PflanzenDéx, zu Heute" })).toBeTruthy();
  expect(tab("Heute").getAttribute("aria-current")).toBe("page");
};
const queryTab = (name: string) => header().queryByRole("link", { name });
const findTab = async (name: string) => {
  await screen.findByRole("navigation", { name: "Hauptnavigation" });
  return tab(name);
};

const account = {
  id: "1",
  email: "lena@example.test",
  displayName: "Lena",
  emailConfirmed: true,
  mayShareWithFriends: true,
};
const response = (status: number, body: unknown = {}) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const SPECIMEN_HINTS = [
  {
    kind: "location_without_zone",
    specimenId: "e1",
    specimenName: "Aloe",
    locationId: "s1",
    text: "„Aloe“ steht am Standort „Kiste“, der noch keine Lichtzone hat.",
    nextAction: "Weise dem Standort „Kiste“ eine Lichtzone zu.",
  },
];

/** The wishlist page loads the candidates and the bought wishes together (US-WUN-01, US-WUN-03). */
const WISHLIST: Record<string, unknown> = {
  "/wishes/candidates": {
    candidates: [],
    zones: [],
    duplicates: [],
    unfit: [],
    hint: {
      text: "Keine offenen Kandidaten in der Wunschliste.",
      nextAction: "Erfasse einen Wunsch mit Ziel-Lichtzone.",
    },
    replenishment: {
      buffer: 2,
      zones: [],
      discoverZone: null,
      actions: { discover: false, suggestions: false },
      nextAction: null,
    },
  },
  "/wishes/bought": {
    bought: [],
    hint: { text: "Noch kein Wunsch ist als gekauft vermerkt.", nextAction: "Gekauft" },
  },
  "/wishes/discarded": {
    discarded: [],
    hint: { text: "Kein Wunsch ist verworfen.", nextAction: "Verwerfen" },
  },
};

/** A species as the catalog delivers it, for the profile page at `/species/a1`. */
const PROFILE_SPECIES = {
  id: "a1",
  latinName: "Dracaena trifasciata",
  genus: "Dracaena",
  epithet: "trifasciata",
  cultivar: null,
  germanName: "Bogenhanf",
  englishName: null,
  synonyms: [],
  familyGerman: null,
  familyLatin: null,
  difficulty: 1,
  standardLevel: 2,
  lightDemandLux: 15000,
  dormancyFrom: null,
  dormancyUntil: null,
  locationHint: null,
  growthMeasure: "height",
  etiolationSigns: "Blätter kippen.",
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: "Aufrecht.",
  botanicalStory: null,
  source: null,
  reviewStatus: "reviewed",
  createdBy: "user",
  own: false,
  version: 1,
};

/**
 * The reads the signed-in frame makes on every page (issue 1625), each answered without data: the list of "Heute", the
 * account profile (no reminder switched on), the watering reminders, the treatments and the hints. The Pokédex reads and
 * the lock states come from `pokedexReadAnswer`.
 */
const FRAME_READS: Record<string, unknown> = {
  "/today": { date: "2026-10-03", upcoming: 0, items: [] },
  "/account/profile": {
    displayName: "Lena",
    timeZone: "Europe/Berlin",
    everythingPrivate: false,
    noRecommendations: false,
    notifications: {},
    replenishBuffer: 2,
    rarityConsent: false,
    positionThresholds: null,
    keyboardShortcuts: "plain",
    motion: "system",
  },
  "/watering/due": { due: [] },
  "/watering/plan": { rows: [] },
  "/treatments": { treatments: [] },
  "/specimens/hints": { hints: [] },
  // The feed banner of the frame (`Banner`, core): nothing new, so the news tile stays hidden.
  "/feed/banner": {
    firstVisit: false,
    count: 0,
    items: [],
    read: [],
    asOf: "2026-10-03T08:00:00.000Z",
  },
  // Not of the frame: the species page asks for the open wishes to choose its actions (US-POK-09, issue 1873).
  "/wishes/candidates": { candidates: [] },
};
/** The body of a read every page of the frame makes, or `undefined`; `caught` are the species the Pokédex reads use. */
const frameRead = (path: string, caught: readonly { species: string }[] = []): unknown =>
  pokedexReadAnswer(path, caught) ?? FRAME_READS[path];

/** The answers of the simple routes; the rest (account, wishlist) is decided in `fakeServer`. */
const ANSWERS: Record<string, unknown> = {
  "/species": { species: [] },
  "/species/a1": PROFILE_SPECIES,
  "/specimens/count": { count: 0, archived: 0 },
  "/specimens/cards": NO_CARDS_PAGE,
  "/specimens/cards/summary": NO_CARDS_SUMMARY,
  "/specimens/archived": { archived: [] },
  "/specimens/distribution": EMPTY_DISTRIBUTION,
  "/locations": { locations: [] },
  "/light-zones": { zones: [] },
  "/specimens": { specimens: [] },
  "/care-profiles": { entries: [] },
  "/care-phases": { phases: [] },
  "/hints": { hints: [] },
  "/specimens/hints": { hints: SPECIMEN_HINTS },
  "/pokedex/ownership": { ownership: { caught: [], unidentified: [] } },
  "/friends": { friends: [] },
  "/friends/requests": { incoming: [], outgoing: [] },
  "/sharing": { shared: [] },
  "/equipment": { equipment: [] },
  "/equipment/zones": { zones: [], unassigned: [] },
  "/equipment/lamps": { limit: null, lamps: [] },
  "/equipment/sensors": { sensors: [], specimens: [], locations: [] },
  "/equipment/needs": { needs: [] },
  "/equipment/wishes": { open: [], bought: [], discarded: [] },
  "/equipment/sharing": { shared: [] },
  "/equipment/substrate": { components: [], stock: [] },
  "/equipment/recommendations": { recommendations: [] },
  "/specimens/light-overview": { rows: [] },
};

function fakeServer(accountStatus = 200, plants = 0, who: object = account) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/account") return response(accountStatus, who);
      if (path === "/specimens/count") return response(200, { count: plants, archived: 0 });
      if (path in ANSWERS) return response(200, ANSWERS[path]);
      if (path in WISHLIST) return response(200, WISHLIST[path]);
      const read = frameRead(path);
      if (read !== undefined) return response(200, read);
      return response(404);
    }),
  );
}

// Heute and its sections are lazy parts: loading them first keeps the waits on the data, not on a cold import (#444).
beforeAll(async () => {
  Element.prototype.setPointerCapture ??= () => undefined;
  // jsdom has no matchMedia: the planning form of the treatments section reads it.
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
  await Promise.all([
    import("@/app/destinations/today-area/today-area"),
    import("../../../today/today-page/today-page"),
    import("../../../care/treatments/treatments-page/treatments-page"),
    import("../../../collection/other-pages/hints-page/hints-page"),
    import("../../flows/onboarding/today-intro/today-intro"),
  ]);
}, 30_000);

beforeEach(() => {
  mgr.getUser.mockReset();
  mgr.signinRedirect.mockClear();
  mgr.signoutRedirect.mockClear();
  window.sessionStorage.clear();
  window.sessionStorage.setItem("pflanzendex.silent_tried", "1");
  window.localStorage.removeItem("pflanzendex.collection-view");
  window.localStorage.setItem(KEEPER_KEY, JSON.stringify(KEEPER));
  window.history.replaceState({}, "", "/");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("US-ACC-01 App", () => {
  it("signed out: welcome page with create account and sign in, no navigation", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(null);
    renderApp();
    expect(screen.getByRole("status").textContent).toContain("Anmeldung wird geprüft");
    await userEvent.click(await screen.findByRole("button", { name: "Konto anlegen" }));
    // US-ACC-01: the silent check of a live session comes first; the registration opens on its return.
    expect(mgr.signinRedirect).toHaveBeenCalledWith({ prompt: "none", redirectMethod: "replace" });
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("US-ACC-01 signed out with a live session at the sign-in service, the welcome page offers 'Konto wechseln', which ends it there", async () => {
    // The tab knows of the live session (US-QS-32): the switch shows only then.
    window.sessionStorage.setItem("pflanzendex.live_session", "1");
    fakeServer();
    mgr.getUser.mockResolvedValue(null);
    renderApp();
    await userEvent.click(await screen.findByRole("button", { name: "Konto wechseln" }));
    // What the device kept goes first (US-QS-30), then the session ends.
    await waitFor(() => expect(mgr.signoutRedirect).toHaveBeenCalledOnce());
    expect(mgr.signinRedirect).not.toHaveBeenCalled();
  });

  it("US-QS-32 signed out without a live session at the sign-in service, the welcome page offers no 'Konto wechseln' and no 'Du bist abgemeldet.'", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(null);
    renderApp();
    await screen.findByRole("button", { name: "Konto anlegen" });
    expect(screen.queryByRole("button", { name: "Konto wechseln" })).toBeNull();
    expect(screen.queryByText("Du bist abgemeldet.")).toBeNull();
  });

  it("US-SOZ-01 IL-7 signed out with an opened friend link: the welcome page says the link stays, the address holds no code and nothing is sent", async () => {
    window.history.replaceState({}, "", "/friends#friend-code=ABCDEFGHJKMNPQRSTVWXYZ01");
    keepFriendLink();
    fakeServer();
    mgr.getUser.mockResolvedValue(null);
    try {
      renderApp();
      expect(await screen.findByText("Melde dich an. Dein Link bleibt erhalten.")).toBeTruthy();
      expect(window.location.href).not.toContain("ABCD");
      const sent = vi
        .mocked(fetch)
        .mock.calls.map(([url, init]) => `${String(url)} ${String(init?.body ?? "")}`);
      expect(sent.join("\n")).not.toContain("ABCD");
      expect(screen.queryByText("Du bist abgemeldet.")).toBeNull();
    } finally {
      forgetFriendCode();
    }
  });

  it('an error while loading the account offers "Erneut versuchen" and then loads the account', async () => {
    fakeServer(500);
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Dein Konto konnte gerade nicht geladen werden.",
    );
    fakeServer();
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByRole("navigation", { name: "Hauptnavigation" })).toBeTruthy();
  });

  it("US-QS-32 a keeper signed in on this device sees a failed account load inside both bars, and a retry that fails again says so", async () => {
    window.localStorage.setItem(
      KEEPER_KEY,
      JSON.stringify({ ...KEEPER, expires_at: Math.floor(Date.now() / 1000) + 3600 }),
    );
    fakeServer(500);
    mgr.getUser.mockResolvedValue(KEEPER);
    const { container } = renderApp();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Dein Konto konnte gerade nicht geladen werden.",
    );
    // The frame stays: the bottom bar is drawn, and the error sits in the page's main column.
    expect(container.querySelector("[data-start-bar]")).not.toBeNull();
    expect(screen.getByRole("main").contains(screen.getByRole("alert"))).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Wieder nicht geladen.");
    fakeServer();
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByRole("navigation", { name: "Hauptnavigation" })).toBeTruthy();
  });

  it("US-ACC-05 a new person without account is asked for the invitation code, then lands in the app", async () => {
    let registered = false;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        const path = new URL(String(url)).pathname;
        if (path === "/registration/invitation" && init?.method === "POST") {
          registered = true;
          return response(200, { registered: true });
        }
        if (path === "/account")
          return registered
            ? response(200, account)
            : response(403, {
                error: { code: "invitation.required", text: "Nur mit Einladungscode." },
              });
        const read = frameRead(path);
        if (read !== undefined) return response(200, read);
        return response(404);
      }),
    );
    mgr.getUser.mockResolvedValue({
      access_token: "tok",
      expired: false,
      profile: { sub: "newcomer" },
    });
    window.localStorage.setItem(
      "oidc.user:http://auth/realm:pflanzendex-web",
      JSON.stringify({ access_token: "tok", profile: { sub: "newcomer" } }),
    );
    renderApp();
    expect(await screen.findByRole("heading", { name: "Einladungscode" })).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
    await userEvent.type(screen.getByRole("textbox", { name: "Einladungscode" }), "ABCD-EFGH");
    await userEvent.click(screen.getByRole("button", { name: "Registrieren" }));
    expect(await screen.findByRole("navigation", { name: "Hauptnavigation" })).toBeTruthy();
    expect(queryTab("Betreiber")).toBeNull();
  });

  it("US-QS-32 · US-ACC-05 the operator reaches Betreiber and its numbers from a row of Konto, not from a tab", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const path = new URL(String(url)).pathname;
        if (path === "/account") return response(200, { ...account, operator: true });
        if (path === "/operator/overview")
          return response(200, {
            accounts: 3,
            activeAccounts: 2,
            activeWindowDays: 30,
            cost: null,
            costPerUser: { known: false, reason: "no_figure" },
            invitationOnly: false,
            invitations: [],
            invitationTotal: 0,
          });
        const read = frameRead(path);
        if (read !== undefined) return response(200, read);
        return response(404);
      }),
    );
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp();
    await userEvent.click(await findTab("Konto"));
    expect(queryTab("Betreiber")).toBeNull();
    const rows = within(await screen.findByRole("navigation", { name: "Abschnitte von Konto" }));
    expect(rows.queryByRole("link", { name: "Prüfliste" })).toBeNull();
    await userEvent.click(await rows.findByRole("link", { name: "Betreiber" }));
    expect(await screen.findByRole("heading", { name: "Betreiber" })).toBeTruthy();
    // The tab of the page is Konto, still: Prüfliste and Betreiber are rows in its stack (SG-NAV-01).
    expect(tab("Konto").getAttribute("aria-current")).toBe("page");
    // The numbers are a page of their row on the overview (US-QS-15).
    await userEvent.click(await screen.findByRole("link", { name: /^Zahlen/ }));
    expect(
      (await screen.findByText("Kosten pro aktivem Konto")).nextElementSibling?.textContent,
    ).toMatch(/^unbekannt/);
  });

  it("US-QS-32 · US-BES-10 a reviewer gets the row Prüfliste in Konto and no tab, no Betreiber row", async () => {
    fakeServer(200, 0, { ...account, reviewer: true });
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/account");
    const rows = within(await screen.findByRole("navigation", { name: "Abschnitte von Konto" }));
    expect(await rows.findByRole("link", { name: "Prüfliste" })).toBeTruthy();
    expect(rows.queryByRole("link", { name: "Betreiber" })).toBeNull();
    expect(queryTab("Prüfliste")).toBeNull();
    expect(
      within(screen.getByRole("navigation", { name: "Navigation unten" }))
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Heute", "Sammlung", "Entdecken", "Freunde", "Konto"]);
  });

  it("US-QS-32 · US-DEV-06 with the function group social off the bar keeps its five tabs: Freunde says Aus and opens its page in Was die App kann (SG-NAV-01)", async () => {
    fakeServer(200, 0, { ...account, features: { social: false } });
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/today");
    const bar = within(await screen.findByRole("navigation", { name: "Navigation unten" }));
    expect(bar.getAllByRole("link")).toHaveLength(5);
    const friends = bar.getByRole("link", { name: "Freunde, Aus" });
    expect(friends.getAttribute("href")).toBe("/account/functions/friends");
    expect(bar.queryByRole("button", { name: "Mehr" })).toBeNull();
    await userEvent.click(friends);
    // The tap opens the page of Freunde in "Was die App kann" (P-09): who switched it off, and no switch for the keeper.
    expect(
      await screen.findByText(
        "Der Betreiber hat die Funktion für alle ausgeschaltet, darum kannst du sie nicht einschalten.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Freunde" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    // "Konto" is the one current tab, not "Freunde".
    expect(
      within(screen.getByRole("navigation", { name: "Navigation unten" }))
        .getAllByRole("link")
        .filter((l) => l.getAttribute("aria-current") === "page")
        .map((l) => l.textContent),
    ).toEqual(["Konto"]);
  });

  it("US-QS-32 a plain keeper has neither row in Konto: the list is the sections and Abmelden", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/account");
    const rows = within(await screen.findByRole("navigation", { name: "Abschnitte von Konto" }));
    await rows.findByRole("button", { name: "Abmelden" });
    expect(rows.queryByRole("link", { name: "Prüfliste" })).toBeNull();
    expect(rows.queryByRole("link", { name: "Betreiber" })).toBeNull();
  });

  it("US-QS-16 · US-ONB-01 signed in: starts on Heute with the first plant for a new account", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp();
    expect(
      await screen.findByRole("heading", { name: "Schritt 1 von 2: Deine erste Pflanze" }),
    ).toBeTruthy();
    expectHeute();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await userEvent.click(screen.getByRole("button", { name: "Überspringen" }));
    // One tap shows the result line with the way back; the skip is stored when the window has run out (F-0333).
    // The line and the announcement of the shared live region (SG-FEED-03).
    expect(await screen.findAllByText("Einführung übersprungen")).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Rückgängig/ })).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(UNDO_MS);
    });
    // Without a plant Heute names what is missing and offers the first plant (US-QS-32, F-0335); the way to Sammlung is the tab.
    expect(await screen.findByRole("heading", { name: "Noch keine Pflanze" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pflanze anlegen" })).toBeTruthy();
    await userEvent.click(tab("Sammlung"));
    expect(await screen.findByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
    expect(tab("Sammlung").getAttribute("aria-current")).toBe("page");
  }, 20000);

  it("signed in: the navigation switches between all views", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp();
    await userEvent.click(await findTab("Entdecken"));
    await userEvent.click(await screen.findByRole("button", { name: "Katalog" }));
    expect(await screen.findByRole("heading", { name: "Katalog" })).toBeTruthy();
    const species = tab("Entdecken");
    expect(species.getAttribute("aria-current")).toBe("page");

    await userEvent.click(tab("Sammlung"));
    expect(await screen.findByText("Noch keine Pflanze", { exact: false })).toBeTruthy();
    expect(tab("Sammlung").getAttribute("aria-current")).toBe("page");
    expect(species.getAttribute("aria-current")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Ansicht" }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Standorte und Lichtzonen verwalten" }),
    );
    expect(await screen.findByRole("heading", { level: 2, name: /^Standorte/ })).toBeTruthy();

    await userEvent.click(tab("Konto"));
    expect(await screen.findByRole("heading", { level: 1, name: "Konto" })).toBeTruthy();
    // The profile row names the account by name and e-mail; the settings row also names it (once the profile is loaded).
    expect(await screen.findByRole("link", { name: /lena@example\.test/ })).toBeTruthy();
    expect(screen.getByText("lena@example.test")).toBeTruthy();
  });

  it("US-QS-14 · US-BES-09 the old address /care-profile opens the species mode, where a species is chosen; there is no tab Pflegeprofil", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/care-profile");
    expect(await screen.findByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Arten" }).getAttribute("aria-pressed")).toBe("true");
    expect(tab("Sammlung").getAttribute("aria-current")).toBe("page");
    expect(queryTab("Pflegeprofil")).toBeNull();
  });

  it("US-QS-14 · US-BES-09 the species page opens my care profile from its care part, which says what to do without a specimen", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/species/a1");
    // US-QS-32: my care profile is a page one step above the species page (issue 1855).
    await userEvent.click(await screen.findByRole("tab", { name: "Pflege" }));
    await userEvent.click(await screen.findByRole("link", { name: "Pflegeprofil bearbeiten" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Mein Pflegeprofil" }),
    ).toBeTruthy();
    expect(await screen.findByText(/Du hast noch keine Pflanze dieser Art/)).toBeTruthy();
  });

  it("US-QS-21 the profile at its own address is one screen: the frame is marked to fit, and the header holds the primary action", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/discover/species/a1");
    expect(await screen.findByRole("button", { name: "Pflanze anlegen" })).toBeTruthy();
    // The page (main) has no region of its own; the side navigation of the shell is not the page (see the drafts INDEX).
    expect(document.querySelector("main [data-scroll-region]")).toBeNull();
  });

  it("US-QS-14 · US-PHA-01 the old address /care-phases opens the plants grouped by care phase", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/care-phases");
    expect(await screen.findByText(/^Keine Pflanze hat eine Pflegephase\./)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Ansicht" }));
    expect(
      (await screen.findByRole("menuitemradio", { name: /Nach Pflegephase/ })).getAttribute(
        "aria-checked",
      ),
    ).toBe("true");
    await userEvent.keyboard("{Escape}");
    expect(tab("Sammlung").getAttribute("aria-current")).toBe("page");
    expect(queryTab("Pflegephasen")).toBeNull();
  });

  it("US-QS-14 · US-LIC-01 the old address /light opens the management of the locations in the Sammlung, with a way back", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/light");
    expect(await screen.findByRole("heading", { level: 2, name: /^Standorte/ })).toBeTruthy();
    expect(tab("Sammlung").getAttribute("aria-current")).toBe("page");
    expect(queryTab("Standorte und Licht")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ansicht" })).toBeTruthy();
  });

  it("US-QS-14 · US-BES-05 the old address /difficulty opens the species ordered by difficulty in the Sammlung and says what to do without a species", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/difficulty");
    expect(await screen.findByRole("heading", { name: "Noch keine Art gefangen" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
    expect(tab("Sammlung").getAttribute("aria-current")).toBe("page");
  });

  it("US-QS-14 · US-WUN-01 the old address /wishlist opens the Wunschliste mode and says what to do without a wish", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/wishlist");
    expect(await screen.findByRole("heading", { name: "Noch keine Wünsche" })).toBeTruthy();
    expect(
      await screen.findByText("Hier steht, welche Pflanze als nächste einzieht."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Wünsche" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(tab("Sammlung").getAttribute("aria-current")).toBe("page");
    expect(header().queryByRole("link", { name: "Wunschliste" })).toBeNull();
  });

  it("US-QS-14 · US-QS-18 · US-BES-08 the old address /hints lands on the page Fehlt noch of Heute; its action leads to the view that fixes it", async () => {
    fakeServer(200, 1);
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/hints");
    expect(await screen.findByText(SPECIMEN_HINTS[0]?.text ?? "")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Fehlt noch" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Standorte verwalten" }));
    expect(await screen.findByRole("heading", { level: 2, name: /^Standorte/ })).toBeTruthy();
    expect(tab("Sammlung").getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
  });

  it("US-LIC-03 · US-QS-32 the empty light overview offers Pflanze anlegen, a link to the add-plant form", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/light");
    // The overview is a page of its own (US-QS-32): the management links to it.
    await userEvent.click(await screen.findByRole("link", { name: "Lichtbedarf und Einstufung" }));
    const add = await screen.findByRole("link", { name: "Pflanze anlegen" });
    expect(add.getAttribute("href")).toBe("/collection?view=plants&sheet=new-plant");
  });

  it('choosing a species in the catalog opens the sheet "Pflanze" with the long form; Abbrechen closes it (US-BES-02, US-QS-32)', async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const path = new URL(String(url)).pathname;
        if (path === "/account") return response(200, account);
        if (path === "/locations") return response(200, { locations: [] });
        if (path === "/light-zones") return response(200, { zones: [] });
        if (path === "/specimens/count") return response(200, { count: 0, archived: 0 });
        if (path.startsWith("/specimens/cards"))
          return answerCardRead(new URL(String(url)), []) ?? response(404, {});
        if (path === "/specimens/archived") return response(200, { archived: [] });
        if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
        const species = {
          id: "a1",
          latinName: "Dracaena trifasciata",
          germanName: null,
          synonyms: [],
          difficulty: 1,
          standardLevel: 2,
          lightDemandLux: 15000,
          growthMeasure: "height",
          etiolationSigns: "x",
          successCriteria: "y",
          reviewStatus: "reviewed",
        };
        const read = frameRead(path);
        if (read !== undefined) return response(200, read);
        return response(
          200,
          path === "/species" ? { species: [{ ...species, hit: null }] } : species,
        );
      }),
    );
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp();
    await userEvent.click(await findTab("Entdecken"));
    await userEvent.click(await screen.findByRole("button", { name: "Katalog" }));
    await userEvent.click(await screen.findByRole("button", { name: /Dracaena trifasciata/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Pflanze anlegen" }));
    // The long form is the content of the create sheet; "Abbrechen" in its bar closes the sheet (SG-SHEET-09, SG-FORM-06).
    const sheet = await screen.findByRole("dialog", { name: "Pflanze" });
    expect(await within(sheet).findByRole("form", { name: "Pflanze anlegen" })).toBeTruthy();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Abbrechen" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Pflanze" })).toBeNull();
  });

  it("US-ENT-13 the catalog of the signed-in account lists its own recent searches, not those of another account", async () => {
    fakeServer();
    writeRecentSearches(account.id, ["Aloe"]);
    writeRecentSearches("2", ["Hoya"]);
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp();
    await userEvent.click(await findTab("Entdecken"));
    await userEvent.click(await screen.findByRole("button", { name: "Katalog" }));
    expect(await screen.findByRole("button", { name: "Aloe" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hoya" })).toBeNull();
    window.localStorage.removeItem(recentSearchesKey(account.id));
    window.localStorage.removeItem(recentSearchesKey("2"));
  });

  /** The species mode of the Sammlung: its row opens the page of the species (US-POK-09). */
  async function openSpeciesFromSammlung(show: () => unknown = () => renderApp()) {
    const species = {
      id: "a1",
      latinName: "Dracaena trifasciata",
      germanName: null,
      synonyms: [],
      difficulty: 1,
      standardLevel: 2,
      lightDemandLux: 15000,
      growthMeasure: "height",
      etiolationSigns: "x",
      successCriteria: "y",
      reviewStatus: "reviewed",
    };
    const caught = {
      species: "Dracaena trifasciata",
      speciesId: "a1",
      genus: "Dracaena",
      chips: [],
      specimenCount: 1,
      caughtDate: { date: "2026-01-01", source: "caught_at" },
      germanName: null,
      familyLatin: null,
      familyGerman: null,
      genusSpeciesCount: null,
      source: null,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const path = new URL(String(url)).pathname;
        if (path === "/account") return response(200, account);
        if (path === "/pokedex/ownership")
          return response(200, { ownership: { caught: [caught], unidentified: [] } });
        if (path === "/locations") return response(200, { locations: [] });
        if (path === "/light-zones") return response(200, { zones: [] });
        if (path === "/specimens/count") return response(200, { count: 0, archived: 0 });
        if (path.startsWith("/specimens/cards"))
          return answerCardRead(new URL(String(url)), []) ?? response(404, {});
        if (path === "/specimens/archived") return response(200, { archived: [] });
        if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
        const read = frameRead(path, [caught]);
        if (read !== undefined) return response(200, read);
        return response(
          200,
          path === "/species" ? { species: [{ ...species, hit: null }] } : species,
        );
      }),
    );
    mgr.getUser.mockResolvedValue(KEEPER);
    show();
    await userEvent.click(await findTab("Sammlung"));
    await userEvent.click(screen.getByRole("button", { name: "Arten" }));
    await userEvent.click(await screen.findByRole("button", { name: /^Dracaena trifasciata/ }));
  }

  it("US-POK-09 · US-QS-32 after the way Sammlung species mode, species page, Pflanze anlegen, Abbrechen closes the sheet and the list of the plants shows, not the old species page", async () => {
    await openSpeciesFromSammlung();
    await userEvent.click(await screen.findByRole("button", { name: "Weitere Pflanze anlegen" }));
    expect(await screen.findByRole("dialog", { name: "Pflanze" })).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Pflanze" })).toBeNull();
    expect(screen.queryByRole("heading", { level: 1, name: "Dracaena trifasciata" })).toBeNull();
  });

  it("US-QS-32 · SG-NAV-08 · F-0219 a species opened from the Sammlung stays in that tab: the bar keeps Sammlung selected and the chevron names it and returns to 'Arten'", async () => {
    await openSpeciesFromSammlung();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Dracaena trifasciata" }),
    ).toBeTruthy();
    expect((await findTab("Sammlung")).getAttribute("aria-current")).toBe("page");
    expect(tab("Entdecken").getAttribute("aria-current")).toBeNull();
    // The chevron lands on the list of the species the page came from, in the same destination.
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: /^Dracaena trifasciata/ })).toBeTruthy();
    expect(tab("Sammlung").getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("heading", { name: "Dracaena trifasciata" })).toBeNull();
  });

  it("US-QS-32 · F-0219 Back from the species page of a caught species lands on 'Arten' in the Sammlung", async () => {
    await openSpeciesFromSammlung(() =>
      render(
        <BrowserRouter>
          <App />
        </BrowserRouter>,
      ),
    );
    await screen.findByRole("heading", { level: 1, name: "Dracaena trifasciata" });
    act(() => window.history.back());
    expect(await screen.findByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: /^Dracaena trifasciata/ })).toBeTruthy();
    expect(tab("Sammlung").getAttribute("aria-current")).toBe("page");
  });

  it("US-QS-17 no page shows a version footer", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(null);
    renderApp();
    await screen.findByRole("button", { name: "Anmelden" });
    expect(screen.queryByText(/^Version /)).toBeNull();
  });

  it("US-QS-07 · a deep link opens the page of its address", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/collection");
    expect(await screen.findByText("Noch keine Pflanze", { exact: false })).toBeTruthy();
    expect(tab("Sammlung").getAttribute("aria-current")).toBe("page");
  });

  it("US-QS-07 · US-QS-32 an unknown address shows the not-found view inside the frame, with both bars and its way on", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/gibt-es-nicht");
    await screen.findByRole("navigation", { name: "Hauptnavigation" });
    expect(
      await screen.findByRole("heading", { level: 2, name: "Diese Seite gibt es nicht" }),
    ).toBeTruthy();
    expect(document.title).toBe("Seite nicht gefunden – PflanzenDéx");
    await userEvent.click(screen.getByRole("button", { name: "Zu Heute" }));
    await waitFor(() => expectHeute());
  });

  it("US-QS-07 · the address shows the page and a species profile has its own address", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/species/a1");
    await screen.findByRole("navigation", { name: "Hauptnavigation" });
    await waitFor(() => expect(tab("Entdecken").getAttribute("aria-current")).toBe("page"));
    await waitFor(() =>
      expect(vi.mocked(fetch).mock.calls.map((c) => new URL(String(c[0])).pathname)).toContain(
        "/species/a1",
      ),
    );
  });

  it("US-BES-10 · without the reviewer role /review lands on Heute with a German hint", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/review");
    expect((await screen.findByRole("alert")).textContent).toContain("Prüfliste");
    expectHeute();
  });

  it("US-ACC-05 · without the operator role /operator lands on Heute with a German hint", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/operator");
    expect((await screen.findByRole("alert")).textContent).toContain("Betreiber");
    expectHeute();
  });
});

describe("US-QS-07 browser history", () => {
  it("US-QS-07 · US-QS-32 the back button goes from the start page of a tab to Heute, the first entry of the app (SG-NAV-05)", async () => {
    fakeServer();
    mgr.getUser.mockResolvedValue(KEEPER);
    window.localStorage.clear();
    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>,
    );
    await screen.findByRole("navigation", { name: "Hauptnavigation" });
    await userEvent.click(tab("Sammlung"));
    await userEvent.click(tab("Konto"));
    expect(window.location.pathname).toBe("/account");
    // A tab chosen from another tab takes its place above Heute, so one Back at the start page of "Konto" goes to Heute.
    // waitFor stays outside act: it switches the act environment off while it polls (#1628).
    act(() => window.history.back());
    await waitFor(() => expect(window.location.pathname).toBe("/today"));
    await waitFor(() => expectHeute());
    // Heute is the first entry of the app: the Back after it leaves the app, there is no entry of the app below it.
    expect((window.history.state as { idx: number }).idx).toBe(0);
  });
});

/**
 * A page of Heute, pushed in the stack of the destination and opened by its address at 1440 px: it stands in the second
 * column from 1024 px (`PageSlot`), with the heading of the destination's own content in the first.
 */
const PAGE_ADDRESSES: readonly (readonly [string, string, string])[] = [
  ["Heute: Behandlungen", "/today/treatments", "Heute"],
  ["Heute: Fehlt noch", "/today/hints", "Heute"],
  // The page of one card of each tab: beside its list from 1024 px (US-QS-32); the Sammlung's list is the card grid.
  ["Sammlung: Karte", "/collection/card/Ficus%20benjamina", "Sammlerkarten"],
  ["Entdecken: Karte", "/discover/card/Aloe%20vera?view=suggestions", "Entdecken"],
];

/**
 * A layer of each destination, opened by its address at 1440 px, with the heading of the destination's own content
 * (in Konto the heading of the section that holds the layer).
 */
const LAYER_ADDRESSES: readonly (readonly [string, string, string])[] = [
  ["Sammlung: Wunschliste, Neuer Wunsch", "/collection?view=wishlist&sheet=new-wish", "Sammlung"],
  ["Entdecken: Filter", "/discover?view=catalog&sheet=filters", "Entdecken"],
  ["Entdecken: Art vorschlagen", "/discover?view=catalog&sheet=propose", "Entdecken"],
  ["Einstellungen: Wunschliste", "/account/settings?sheet=wishlist", "Einstellungen"],
  ["Profil: Bearbeiten", "/account/profile?sheet=profile", "Profil"],
];

/** The pane of a page pushed in the stack of Heute (`PageSlot`): it stands in the second column from 1024 px. */
const PANE = "[data-page-pane]";

/** The content column holds the destination's own content: its heading, or else the text of its list. */
function expectOwnContent(content: HTMLElement, expected: string) {
  const heading = content.querySelector("h1");
  if (heading) expect(heading.textContent).toBe(expected);
  else expect(content.textContent).toContain(expected);
}

describe("US-QS-32 from 1024 px a page opens beside the content and a layer opens as a centred dialog", () => {
  beforeEach(() => setViewportWidth(1440));
  afterEach(() => setViewportWidth(360));

  it("US-QS-15 · US-QS-18 the shell does not cap a destination with pages: its frame takes the main column, so a pane fits beside the content (#1027)", async () => {
    fakeServer(200, 1);
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/today/treatments");
    await waitFor(() => expect(document.querySelector(PANE)).not.toBeNull(), {
      timeout: 15000,
    });
    const frame = document.querySelector("[data-layer-host]") as HTMLElement;
    // The shell's wrapper is the direct child of `main` that holds the frame; the cap is lifted only by the frame's `:has`.
    const wrapper = frame.closest("main > div") as HTMLElement;
    expect(wrapper).not.toBeNull();
    expect(wrapper.className).toContain("max-w-180");
    expect(wrapper.className).toContain("has-[[data-layer-host]]:max-w-none");
  }, 20000);

  it.each(PAGE_ADDRESSES)(
    "US-QS-15 %s: the pane is the second column of its destination's frame, the content is the first",
    async (_name, address, expected) => {
      fakeServer(200, 1);
      mgr.getUser.mockResolvedValue(KEEPER);
      renderApp(address);
      // The destinations are lazy parts: the first open of one may take a while on a cold import.
      await waitFor(() => expect(document.querySelector(PANE)).not.toBeNull(), {
        timeout: 15000,
      });
      const pane = document.querySelector(PANE) as HTMLElement;
      const slot = pane.parentElement as HTMLElement;
      const frame = slot.parentElement as HTMLElement;
      expect(pane.closest("main")).not.toBeNull();
      expect(frame.hasAttribute("data-layer-host")).toBe(true);
      expect(frame.lastElementChild).toBe(slot);
      expect(slot.previousElementSibling).toBe(frame.firstElementChild);
      expectOwnContent(frame.firstElementChild as HTMLElement, expected);
    },
    20000,
  );

  it("US-QS-32 · SG-NAV-04 the former address of the layer 'Kosten' leads to its page, with no dialog and no pane beside it", async () => {
    fakeServer(200, 1);
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp("/collection?view=equipment&sheet=costs");
    await screen.findByRole("heading", { level: 1, name: "Kosten" }, { timeout: 15000 });
    expect(document.querySelector("[role='dialog']")).toBeNull();
    const frame = document.querySelector("[data-layer-host]") as HTMLElement;
    expect(frame.querySelector(PANE)).toBeNull();
    expectOwnContent(frame.firstElementChild as HTMLElement, "Kosten");
  }, 20000);

  it.each([
    ["Lichtzonen", "/collection?view=plants&sheet=zones"],
    ["Sammlerkarten", "/collection?view=species&sheet=cards"],
    ["Fortschritt", "/collection?view=species&sheet=progress"],
  ])(
    "US-QS-32 · SG-NAV-04 the former address of the sheet '%s' leads to its page, with no dialog",
    async (title, address) => {
      fakeServer(200, 1);
      mgr.getUser.mockResolvedValue(KEEPER);
      renderApp(address);
      await screen.findByRole("heading", { level: 1, name: title }, { timeout: 15000 });
      expect(document.querySelector("[role='dialog']")).toBeNull();
    },
    20000,
  );

  it.each(LAYER_ADDRESSES)(
    "US-QS-32 %s: the layer is a centred dialog over its destination's frame, the content stays the first column and the pane column holds no layer",
    async (_name, address, expected) => {
      fakeServer(200, 1);
      mgr.getUser.mockResolvedValue(KEEPER);
      renderApp(address);
      // The destinations are lazy parts: the first open of one may take a while on a cold import.
      await waitFor(() => expect(document.querySelector("[role='dialog']")).not.toBeNull(), {
        timeout: 15000,
      });
      const dialog = document.querySelector("[role='dialog']") as HTMLElement;
      const frame = document.querySelector("[data-layer-host]") as HTMLElement;
      expect(dialog.className).toContain("-translate-x-1/2");
      expect(frame.contains(dialog)).toBe(false);
      expect(frame.querySelector(PANE)).toBeNull();
      expect((frame.lastElementChild as HTMLElement).childElementCount).toBe(0);
      expectOwnContent(frame.firstElementChild as HTMLElement, expected);
    },
    20000,
  );
});

describe("US-QS-33 motion follows the account once it is known, the device before", () => {
  const root = document.documentElement;
  afterEach(() => {
    delete root.dataset.motion;
    window.localStorage.removeItem(MOTION_STORAGE_KEY);
  });

  it("US-QS-33 signed in, the account's 'Bewegung aus' applies to the whole app and is kept on this device", async () => {
    fakeServer(200, 0, { ...account, motion: "reduced" });
    mgr.getUser.mockResolvedValue(KEEPER);
    renderApp();
    await screen.findByRole("navigation", { name: "Hauptnavigation" });
    expect(root.dataset.motion).toBe("reduced");
    expect(window.localStorage.getItem(MOTION_STORAGE_KEY)).toBe("reduced");
  });

  it("US-QS-33 the sign-in page follows only the device, also when this device knows an earlier 'Bewegung aus'", async () => {
    window.localStorage.setItem(MOTION_STORAGE_KEY, "reduced");
    restoreMotion();
    expect(root.dataset.motion).toBe("reduced");
    fakeServer();
    mgr.getUser.mockResolvedValue(null);
    renderApp();
    await screen.findByRole("button", { name: "Konto anlegen" });
    expect(root.dataset.motion).toBeUndefined();
  });
});
