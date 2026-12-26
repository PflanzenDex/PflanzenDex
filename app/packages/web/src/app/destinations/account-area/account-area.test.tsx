// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClientProvider } from "@tanstack/react-query";
import { prefetchHints } from "@/app/flows";
import {
  FeaturesProvider,
  createQueryClient,
  type FeatureStates,
  type QueryClient,
} from "@/shared/data";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import {
  AppBarSlotProvider,
  useAppBarSlot,
} from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot";
import { AccountArea } from "./account-area";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";
import { RESUME_PLACE } from "@/shared/platform/routing/scroll-memory/tab-places";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { viewTitle } from "@/shared/patterns/navigation/navigation/navigation";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const account = {
  id: "1",
  email: "lena@example.test",
  displayName: "Lena",
  timeZone: null,
  emailConfirmed: true,
  mayShareWithFriends: true,
};
const profile = {
  displayName: "Lena",
  timeZone: "Europe/Berlin",
  everythingPrivate: false,
  noRecommendations: false,
  notifications: {
    phase: true,
    treatment: true,
    measurement: true,
    watering: true,
    swap: true,
    friends: true,
    equipment: true,
  },
  replenishBuffer: 2,
  positionThresholds: null,
  rarityConsent: false,
  keyboardShortcuts: "plain",
  motion: "system",
};

/** The answers of the parts that only have to load quietly: no subscriptions, no deletion, no AI connections. */
const QUIET: Record<string, unknown> = {
  "/reminders/subscriptions": { subscriptions: [] },
  "/account/deletion": { requested: false },
  "/ai/connections": { connections: [] },
  "/ai/drafts": { drafts: [] },
  "/ai/tasks": { clientConnected: false, tasks: [] },
  "/ai/log": { log: [] },
};

/** A server for the settings section; `status` is the answer to loading the profile, PUT returns what is sent. */
function fakeServer(status = 200, calmMode = false) {
  const puts: Record<string, unknown>[] = [];
  // Like the API, a read after a save answers the saved profile.
  let stored: unknown = profile;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      // The section Erinnerungen (US-MON-08) has its own tests; here it only has to load quietly.
      if (path === "/reminders")
        return response(200, {
          reminders: [
            {
              id: "r",
              localDate: "2026-10-10",
              status: "in_app",
              attempts: 1,
              lastError: null,
              items: [],
            },
          ],
        });
      if (path === "/reminders/settings")
        return response(200, {
          sendTime: "08:00",
          quietFrom: null,
          quietTo: null,
          paused: {},
          measurementDays: 30,
        });
      if (path in QUIET) return response(200, QUIET[path]);
      if (path === "/achievements/settings") return response(200, { calmMode });
      if (path === "/onboarding/style") return response(200, { style: "few", chosen: true });
      if (path === "/achievements")
        return response(200, {
          calmMode: false,
          earnedCount: 0,
          firstStep: { key: "first-measurement-photo.next", specimenId: null, specimenName: null },
          groups: [],
        });
      if (path !== "/account/profile") return response(404, {});
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        puts.push(body);
        stored = body;
        return response(200, body);
      }
      return status === 200
        ? response(200, stored)
        : response(status, { error: { code: "server.error", text: "x" } });
    }),
  );
  return puts;
}

/** The top bar of the shell in miniature: empty until a page claims it, then the page's header (GlobalHeader). */
function TestBar() {
  const bar = useAppBarSlot();
  return (
    <header>
      <div data-app-bar-slot="" ref={bar?.setElement} />
    </header>
  );
}

function Address() {
  const { pathname, hash, search } = useLocation();
  return (
    <>
      <p data-testid="address">{pathname + hash}</p>
      <p data-testid="search">{search}</p>
    </>
  );
}

const show = (
  path = "/account",
  props: { signOut?: () => void; error?: string; overview?: boolean; client?: QueryClient } = {},
) =>
  render(
    <QueryClientProvider client={props.client ?? createQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Address />
        <AccountArea
          api="http://api"
          token={async () => "tok"}
          account={account}
          onSignOut={props.signOut ?? (() => undefined)}
          onEverywhereSignOut={() => undefined}
          {...(props.overview ? { overview: <p>Übersicht</p> } : {})}
          {...(props.error ? { error: props.error } : {})}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );

/** Konto with links beside it that stand for a tab (`brought`) and for the rows of the index. */
const showWithLinks = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Link to="/account/reminders" state={{ [RESUME_PLACE]: true }}>
        Tab
      </Link>
      <Link to="/account/reminders">Erinnerungen wählen</Link>
      <Link to="/account/profile">Profil wählen</Link>
      <AccountArea
        api="http://api"
        token={async () => "tok"}
        account={account}
        onSignOut={() => undefined}
        onEverywhereSignOut={() => undefined}
      />
    </MemoryRouter>,
  );
const follow = async (name: string, heading: string) => {
  await userEvent.click(screen.getByRole("link", { name }));
  await screen.findByRole("heading", { level: 1, name: heading });
};
const headingOf = (name: string) => screen.getByRole("heading", { level: 1, name });

beforeAll(async () => {
  setViewportWidth(390);
  await import("@/account/settings-page/settings-page"); // the section is a lazy part: loading it first keeps the waits on the data
}, 30_000);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-DEV-06 Konto without the AI function", () => {
  it("US-DEV-06 the row KI-Clients is gone while ai is off, its address leads to the index, nothing is asked of /ai", async () => {
    fakeServer();
    render(
      <FeaturesProvider features={{ social: true, ai: false, recommendations: false }}>
        <MemoryRouter initialEntries={["/account/ai-clients"]}>
          <Address />
          <AccountArea
            api="http://api"
            token={async () => "tok"}
            account={account}
            onSignOut={() => undefined}
            onEverywhereSignOut={() => undefined}
          />
        </MemoryRouter>
      </FeaturesProvider>,
    );
    const list = await screen.findByRole("navigation", { name: "Abschnitte von Konto" });
    expect(screen.getByTestId("address").textContent).toBe("/account");
    await within(list).findByRole("link", { name: /^Erinnerungen/ });
    expect(within(list).queryByRole("link", { name: /KI-Clients/ })).toBeNull();
    const asked = vi.mocked(fetch).mock.calls.map(([u]) => new URL(String(u)).pathname);
    expect(asked.some((path) => path.startsWith("/ai"))).toBe(false);
  });
});

describe("US-QS-17 Konto with its sections as views", () => {
  it("US-QS-17 · US-QS-15 Konto is one screen: its frame carries data-fit-screen, so main scrolls inside itself at a larger text size (DS-61, issue 1019)", async () => {
    fakeServer();
    show("/account");
    await screen.findByRole("navigation", { name: "Abschnitte von Konto" });
    expect(document.querySelector("[data-scroll-region]")).toBeNull();
  });

  it("US-QS-17 · US-ACC-01 a section has one h1 with its name and a way back Konto", async () => {
    fakeServer();
    show("/account/reminders");
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Erinnerungen",
    ]);
    expect(screen.getByRole("link", { name: "Zurück zu Konto" }).getAttribute("href")).toBe(
      "/account",
    );
    await screen.findByRole("region", { name: "Erinnerungen" });
  });

  it.each([
    ["a tab brings back takes no focus: it stays on the tab", true],
    ["that is opened takes the focus on its heading", false],
  ])("US-QS-32 · SG-NAV-02 a section %s", async (_, broughtBack) => {
    fakeServer();
    render(
      <MemoryRouter initialEntries={["/account"]}>
        <Link to="/account/reminders" state={broughtBack ? { [RESUME_PLACE]: true } : null}>
          Weiter
        </Link>
        <AccountArea
          api="http://api"
          token={async () => "tok"}
          account={account}
          onSignOut={() => undefined}
          onEverywhereSignOut={() => undefined}
        />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Weiter" });
    await userEvent.click(link);
    await screen.findByRole("region", { name: "Erinnerungen" });
    const heading = screen.getByRole("heading", { level: 1, name: "Erinnerungen" });
    expect(document.activeElement).toBe(broughtBack ? link : heading);
  });

  it("US-QS-32 · SG-NAV-02 a section a tab brought back takes the focus again when it is chosen after another one", async () => {
    fakeServer();
    showWithLinks("/account");
    await follow("Tab", "Erinnerungen");
    await follow("Profil wählen", "Profil");
    expect(document.activeElement).toBe(headingOf("Profil"));
    await follow("Erinnerungen wählen", "Erinnerungen");
    expect(document.activeElement).toBe(headingOf("Erinnerungen"));
  });

  it("US-MON-08 · US-QS-32 the section Erinnerungen names its two pauses by their effect: Ruhezeit and Erinnerungen aussetzen (F-0287)", async () => {
    fakeServer();
    show("/account/reminders");
    const region = await screen.findByRole("region", { name: "Erinnerungen" });
    expect(await within(region).findByText("Uhrzeit, Ruhezeit und Messung")).toBeTruthy();
    expect(within(region).getByText("Je Anlass bis zu einem Datum")).toBeTruthy();
    expect(region.textContent).not.toMatch(/Erinnerungspause|Pausen je Anlass|einem Tag/);
    // The hint of the quiet hours sits in the layer Wann erinnern?, which renders only when its address is open.
    cleanup();
    show("/account/reminders?sheet=times");
    expect(await screen.findByText(/Beide Zeiten leer: keine Ruhezeit\./)).toBeTruthy();
  });

  it("US-QS-17 · US-ACC-01 · issue 2014 the section Profil is one page of facts (name, e-mail, zone), with Bearbeiten and no greeting card or sign-out row", async () => {
    fakeServer();
    const signOut = vi.fn();
    show("/account/profile", { signOut });
    const profileSection = screen.getByRole("region", { name: "Profil" });
    expect(await within(profileSection).findByText("Lena")).toBeTruthy();
    expect(within(profileSection).getByText("lena@example.test")).toBeTruthy();
    expect(within(profileSection).getByText("Europe/\u200bBerlin")).toBeTruthy();
    expect(screen.queryByText(/Hallo/)).toBeNull();
    // One "Profil": the settings hold no second row of that name, and the form is not open until "Bearbeiten" opens it.
    expect(screen.queryByLabelText("Anzeigename")).toBeNull();
    expect(screen.getByRole("button", { name: "Bearbeiten" })).toBeTruthy();
    // The way out is the row "Abmelden" in the index (Q-154: no dialog); a page of a section holds none.
    expect(within(profileSection).queryByRole("button", { name: /abmelden/i })).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("US-QS-17 · US-ACC-01 a sign-in error stays visible in the section Profil", async () => {
    fakeServer();
    show("/account/profile", { error: "Die Abmeldung ist fehlgeschlagen." });
    expect(
      (await within(screen.getByRole("region", { name: "Profil" })).findByRole("alert"))
        .textContent,
    ).toContain("Abmeldung ist fehlgeschlagen");
  });

  it("US-ACC-01 · Q-154 a failed sign-out shows its error above the rows, and the row Abmelden tries again", async () => {
    fakeServer();
    const signOut = vi.fn();
    show("/account", { signOut, error: "Abmelden hat nicht geklappt: Prüfe deine Verbindung." });
    expect(screen.getByRole("alert").textContent).toContain("Abmelden hat nicht geklappt");
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Abmelden" }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("US-QS-17 · US-ACC-02 · issue 2014 Bearbeiten opens the form in one step, Sichern saves, the sheet closes and the page shows the new name", async () => {
    const puts = fakeServer();
    show("/account/profile");
    await screen.findByText("Europe/\u200bBerlin");
    await userEvent.click(screen.getByRole("button", { name: "Bearbeiten" }));
    expect(screen.getByTestId("search").textContent).toBe("?sheet=profile");
    const name = await screen.findByLabelText("Anzeigename");
    await userEvent.clear(name);
    await userEvent.type(name, "Lena L");
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]?.["displayName"]).toBe("Lena L");
    await waitFor(() => expect(screen.queryByLabelText("Anzeigename")).toBeNull());
    expect(screen.getByTestId("search").textContent).toBe("");
    expect(within(screen.getByRole("region", { name: "Profil" })).getByText("Lena L")).toBeTruthy();
  });

  it("US-QS-17 · issue 2014 the old address of the Profil sheet in the settings leads to the page Profil with its form open", async () => {
    fakeServer();
    show("/account/settings?sheet=profile");
    expect(screen.getByTestId("address").textContent).toBe("/account/profile");
    expect(screen.getByTestId("search").textContent).toBe("?sheet=profile");
    expect(await screen.findByLabelText("Anzeigename")).toBeTruthy();
  });

  it("US-QS-08 closing a layer of a section gives the focus back to its row, not to the heading (issue 1315)", async () => {
    fakeServer();
    show("/account/settings");
    const row = await screen.findByRole("button", { name: /^Wunschliste/ });
    await userEvent.click(row);
    await screen.findByRole("button", { name: "Sichern" });
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Sichern" })).toBeNull());
    await vi.waitFor(() => expect(document.activeElement?.textContent).toContain("Wunschliste"));
  });

  it("US-QS-08 · issue 2014 closing the form of the Profil gives the focus back to Bearbeiten", async () => {
    fakeServer();
    show("/account/profile");
    await screen.findByText("Europe/\u200bBerlin");
    const edit = screen.getByRole("button", { name: "Bearbeiten" });
    await userEvent.click(edit);
    await screen.findByLabelText("Anzeigename");
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.queryByLabelText("Anzeigename")).toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(edit));
  });

  it("US-QS-17 · P-09 the section Einstellungen shows a skeleton with one status while loading", async () => {
    fakeServer();
    delayLoads();
    show("/account/settings");
    const section = screen.getByRole("region", { name: "Einstellungen" });
    expect((await within(section).findByRole("status")).textContent).toContain(
      "Einstellungen werden geladen",
    );
  });

  it("US-QS-17 · P-10 failing settings show their error with a retry", async () => {
    fakeServer(500);
    show("/account/settings");
    const section = screen.getByRole("region", { name: "Einstellungen" });
    expect(await within(section).findByRole("button", { name: /Erneut versuchen/ })).toBeTruthy();
  });

  it("US-QS-17 · US-LIC-01 the section Einstellungen has a link to Standorte und Lichtzonen in the Sammlung", async () => {
    fakeServer();
    show("/account/settings");
    await screen.findByRole("link", { name: /^Benachrichtigungen/ });
    const link = screen.getByRole("link", { name: "Standorte und Lichtzonen verwalten" });
    expect(link.getAttribute("href")).toBe("/collection?view=plants&manage=locations");
  });

  it("US-QS-17 · US-QS-05 · Q-151 the section Daten und Datenschutz names what is recorded about the use and holds the rows to download and delete", async () => {
    fakeServer();
    show("/account/data");
    const section = within(screen.getByRole("region", { name: "Daten und Datenschutz" }));
    expect(await section.findByText("Nutzungsanalyse: keine")).toBeTruthy();
    expect(section.getByText(/wann du zuletzt aktiv warst/)).toBeTruthy();
    expect(section.getByText(/nur die Zahl der aktiven Konten/)).toBeTruthy();
    expect(section.getByText(/Ort- und Kameradaten/)).toBeTruthy();
    expect(section.getByText(/Standort, Notizen, Behandlungen/)).toBeTruthy();
    expect(await section.findByRole("button", { name: /^Meine Daten herunterladen/ })).toBeTruthy();
    expect(await section.findByRole("button", { name: /^Konto löschen/ })).toBeTruthy();
  });

  it("US-QS-17 · Q-151 the old address of Nutzungsdaten leads to Daten und Datenschutz", () => {
    fakeServer();
    show("/account/measured");
    expect(screen.getByTestId("address").textContent).toBe("/account/data");
  });

  it("US-QS-17 · US-ONB-06 the section Was die App kann shows the overview of the shell", () => {
    fakeServer();
    show("/account/functions", { overview: true });
    expect(
      within(screen.getByRole("region", { name: "Was die App kann" })).getByText("Übersicht"),
    ).toBeTruthy();
  });

  it("US-QS-17 · US-ONB-06 without an overview its address leads to the index", () => {
    fakeServer();
    show("/account/functions");
    expect(screen.getByTestId("address").textContent).toBe("/account");
  });
});

describe("US-QS-17 the address names a section", () => {
  it.each([
    ["profile", "Profil"],
    ["settings", "Einstellungen"],
    ["data", "Daten und Datenschutz"],
  ])("US-QS-17 /account/%s focuses the heading %s", async (segment, name) => {
    fakeServer();
    show(`/account/${segment}`);
    const heading = screen.getByRole("heading", { level: 1, name });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it.each([
    ["#profil", "/account/profile"],
    ["#einstellungen", "/account/settings"],
    ["#erfolge", "/account/achievements"],
    ["#erinnerungen", "/account/reminders"],
    ["#ki-clients", "/account/ai-clients"],
    ["#gemessen", "/account/data"],
    ["#daten", "/account/data"],
  ])(
    "US-QS-17 the former address /account%s opens %s and replaces the address",
    async (hash, to) => {
      fakeServer();
      show(`/account${hash}`);
      expect(screen.getByTestId("address").textContent).toBe(to);
    },
  );

  it("US-QS-17 an unknown anchor or section shows the index", () => {
    fakeServer();
    show("/account#gibt-es-nicht");
    expect(screen.getByTestId("address").textContent).toBe("/account#gibt-es-nicht");
    cleanup();
    show("/account/gibt-es-nicht");
    expect(screen.getByTestId("address").textContent).toBe("/account");
  });

  it("US-QS-17 Back to the index puts the focus on the row the keeper came from", async () => {
    fakeServer();
    show();
    const row = await screen.findByRole("link", { name: /^Erinnerungen/ });
    await userEvent.click(row);
    const heading = await screen.findByRole("heading", { level: 1, name: "Erinnerungen" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    await userEvent.click(screen.getByRole("link", { name: "Zurück zu Konto" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("link", { name: /^Erinnerungen/ })),
    );
  });
});

describe("US-QS-15 · US-QS-17 Konto opens Einstellungen in the pane on a wide screen", () => {
  afterEach(() => setViewportWidth(390));

  it("US-QS-32 · SG-NAV-02 beside the index a section a tab brings back over Einstellungen leaves the focus on the tab", async () => {
    setViewportWidth(1280);
    fakeServer();
    showWithLinks("/account");
    await screen.findByRole("heading", { level: 1, name: "Einstellungen" });
    await follow("Tab", "Erinnerungen");
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Tab" }));
  });

  /** The column of the index: the wrapper of its navigation. */
  const indexColumn = () =>
    screen.getByRole("navigation", { name: "Abschnitte von Konto" }).parentElement as HTMLElement;

  it("US-QS-15 · US-QS-17 from 1280 px /account shows Einstellungen in the pane beside the index, never the placeholder (#1027)", async () => {
    setViewportWidth(1280);
    fakeServer();
    show("/account");
    expect(await screen.findByRole("heading", { level: 1, name: "Einstellungen" })).toBeTruthy();
    expect(screen.queryByText("Wähle links einen Abschnitt.")).toBeNull();
    expect(screen.getByTestId("address").textContent).toBe("/account");
    expect(indexColumn().className).not.toContain("hidden");
  });

  it("US-QS-15 · US-QS-17 at 1024 px the index stays visible beside the default Einstellungen (#1027)", async () => {
    setViewportWidth(1024);
    fakeServer();
    show("/account");
    await screen.findByRole("heading", { level: 1, name: "Einstellungen" });
    expect(indexColumn().className).not.toContain("hidden");
  });

  it("US-QS-17 the default Einstellungen takes no focus on arrival (#1027)", async () => {
    setViewportWidth(1280);
    fakeServer();
    show("/account");
    const heading = await screen.findByRole("heading", { level: 1, name: "Einstellungen" });
    expect(document.activeElement).not.toBe(heading);
  });

  it("US-QS-17 · US-QS-15 below 1024 px /account shows the index alone, no section", async () => {
    setViewportWidth(390);
    fakeServer();
    show("/account");
    expect(await screen.findByRole("heading", { level: 1, name: "Konto" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "Einstellungen" })).toBeNull();
  });

  it("US-QS-15 a section's title and content stand in one column of at most 720 px (issue 3171)", async () => {
    setViewportWidth(1440);
    fakeServer();
    show("/account/settings");
    const heading = await screen.findByRole("heading", { level: 1, name: "Einstellungen" });
    const column = heading.closest("[data-layer-host]")?.firstElementChild as HTMLElement;
    expect(column.className.split(" ")).toContain("max-w-180");
    expect(column.className).not.toContain("max-w-none");
    // The content with its own frame (the settings) stands in the same column as the title above it.
    await waitFor(() => expect(column.querySelector("[data-layer-host]")).not.toBeNull());
  });
});

describe("US-QS-32 the index stays beside the section while a layer is open, from 1280 px", () => {
  beforeEach(() => setViewportWidth(1280));
  afterEach(() => setViewportWidth(390));

  /** The column of the index: the wrapper of its navigation; it is shown beside the section with `xl:block`. An open layer makes the page behind it inert. */
  const indexColumn = () =>
    screen.getByRole("navigation", { name: "Abschnitte von Konto", hidden: true })
      .parentElement as HTMLElement;
  const shownBesideSection = () => indexColumn().className.includes("xl:block");

  it("US-QS-32 an open settings layer is a centred dialog and the index stays beside the section", async () => {
    fakeServer();
    show("/account/settings?sheet=wishlist");
    await screen.findByRole("dialog", { name: "Wunschliste" });
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(shownBesideSection()).toBe(true);
  });

  it("US-QS-32 · issue 2014 the form of the Profil is a centred dialog over its page and the index stays", async () => {
    fakeServer();
    show("/account/profile?sheet=profile");
    await screen.findByRole("dialog", { name: "Profil" });
    expect(shownBesideSection()).toBe(true);
  });

  it("US-QS-15 an address with an unknown sheet keeps the index beside the section", async () => {
    fakeServer();
    show("/account/settings?sheet=bogus");
    await screen.findByRole("heading", { level: 1, name: "Einstellungen" });
    expect(shownBesideSection()).toBe(true);
  });

  it("US-QS-15 a settings layer address of another section keeps the index beside it", async () => {
    fakeServer();
    show("/account/reminders?sheet=wishlist");
    await screen.findByRole("heading", { level: 1 });
    expect(shownBesideSection()).toBe(true);
  });
});

describe("US-QS-14 · US-QS-17 Konto has exactly one h1 on every width", () => {
  afterEach(() => setViewportWidth(390));

  const headings1 = () => screen.queryAllByRole("heading", { level: 1 }).map((h) => h.textContent);

  it("US-QS-14 · US-QS-17 on a wide screen the index and the default section have one h1 (desktop Konto)", async () => {
    setViewportWidth(1440);
    fakeServer();
    show("/account");
    await screen.findByRole("heading", { level: 1, name: "Einstellungen" });
    expect(headings1()).toEqual(["Einstellungen"]);
  });

  it("US-QS-14 · US-QS-17 on a wide screen a section beside the index keeps one h1, its name", async () => {
    setViewportWidth(1440);
    fakeServer();
    show("/account/profile");
    await screen.findByRole("region", { name: "Profil" });
    expect(headings1()).toEqual(["Profil"]);
  });

  it("US-QS-32 · SG-HEAD-03 · SG-TYPE-04 beside an open section the title Konto is a label, not a second h1: Large Title, sized by its row so that no word breaks at 200 % text", async () => {
    setViewportWidth(1440);
    fakeServer();
    const { container } = show("/account/profile");
    await screen.findByRole("region", { name: "Profil" });
    const label = screen.getByText("Konto", { selector: "p" });
    expect(label.className).toContain("text-large-title");
    expect(label.style.fontSize).toBe(
      "min(var(--text-large-title), max(var(--text-xl), calc(100cqi / 5 / 0.7)))",
    );
    expect(label.parentElement?.className).toContain("[container-type:inline-size]");
    expect(container.querySelectorAll("h1")).toHaveLength(1);
  });

  it("US-QS-14 · US-QS-17 on a phone the section Profil has one h1 and the page header's way back", async () => {
    setViewportWidth(390);
    fakeServer();
    show("/account/profile");
    await screen.findByRole("region", { name: "Profil" });
    expect(headings1()).toEqual(["Profil"]);
    expect(screen.getByRole("link", { name: "Zurück zu Konto" }).getAttribute("href")).toBe(
      "/account",
    );
  });

  it("US-QS-32 on a phone the section Einstellungen puts its h1 and its way back into the top bar, the content keeps none (issue 2231)", async () => {
    setViewportWidth(390);
    fakeServer();
    const { container } = render(
      <MemoryRouter initialEntries={["/account/settings"]}>
        <AppBarSlotProvider>
          <TestBar />
          <main>
            <AccountArea
              api="http://api"
              token={async () => "tok"}
              account={account}
              onSignOut={() => undefined}
              onEverywhereSignOut={() => undefined}
            />
          </main>
        </AppBarSlotProvider>
      </MemoryRouter>,
    );
    const bar = container.querySelector("[data-app-bar-slot]") as HTMLElement;
    await within(bar).findByRole("heading", { level: 1, name: "Einstellungen" });
    expect(within(bar).getByRole("link", { name: "Zurück zu Konto" })).toBeTruthy();
    expect(container.querySelector("main h1")).toBeNull();
    expect(headings1()).toEqual(["Einstellungen"]);
  });

  it.each([
    ["achievements", "Erfolge und Rückblick"],
    ["reminders", "Erinnerungen"],
    ["ai-clients", "KI-Clients"],
    ["functions", "Was die App kann"],
    ["news", "Neu in PflanzenDéx"],
    ["data", "Daten und Datenschutz"],
  ])(
    "US-QS-32 · SG-HEAD-01 · SG-HEAD-04 on a phone the section %s puts its h1 %s and its way back into the top bar like every sub-page: no brand in the bar, no heading in the content (owner decision 2026-12-17)",
    async (section, title) => {
      setViewportWidth(390);
      fakeServer();
      const { container } = render(
        <MemoryRouter initialEntries={[`/account/${section}`]}>
          <AppBarSlotProvider>
            <TestBar />
            <main>
              <AccountArea
                api="http://api"
                token={async () => "tok"}
                account={account}
                onSignOut={() => undefined}
                onEverywhereSignOut={() => undefined}
                overview={<p>Übersicht</p>}
              />
            </main>
          </AppBarSlotProvider>
        </MemoryRouter>,
      );
      const bar = container.querySelector("[data-app-bar-slot]") as HTMLElement;
      await within(bar).findByRole("heading", { level: 1, name: title });
      expect(within(bar).getByRole("link", { name: "Zurück zu Konto" })).toBeTruthy();
      expect(container.querySelector("main h1")).toBeNull();
      expect(headings1()).toEqual([title]);
    },
  );

  it("US-QS-32 · SG-HEAD-01 the index on a phone shows the large title Konto: the one h1 in the content, its copy hidden in the bar, no brand in the bar", async () => {
    setViewportWidth(390);
    fakeServer();
    const { container } = render(
      <MemoryRouter initialEntries={["/account"]}>
        <AppBarSlotProvider>
          <TestBar />
          <main>
            <AccountArea
              api="http://api"
              token={async () => "tok"}
              account={account}
              onSignOut={() => undefined}
              onEverywhereSignOut={() => undefined}
            />
          </main>
        </AppBarSlotProvider>
      </MemoryRouter>,
    );
    await screen.findByRole("navigation", { name: "Abschnitte von Konto" });
    const h1 = container.querySelector("main h1") as HTMLElement;
    expect(h1.textContent).toBe("Konto");
    expect(h1.className).toContain("text-large-title");
    expect(h1.className).toContain("font-bold");
    const bar = container.querySelector("[data-app-bar-slot]") as HTMLElement;
    expect(bar.querySelector("h1")).toBeNull();
    expect(bar.querySelector("[data-bar-title]")?.textContent).toBe("Konto");
    expect(headings1()).toEqual(["Konto"]);
  });

  it("US-QS-14 the index on a phone keeps the one h1 Konto", async () => {
    setViewportWidth(390);
    fakeServer();
    show("/account");
    await screen.findByRole("navigation", { name: "Abschnitte von Konto" });
    expect(headings1()).toEqual(["Konto"]);
  });
});

describe("US-ONB-09 the keeper's switch achievement_views hides the section Erfolge in Konto", () => {
  /** Konto with the keeper's features, the way the signed-in shell gives them to the area. */
  const showWith = (path: string, features: FeatureStates) =>
    render(
      <FeaturesProvider features={features}>
        <MemoryRouter initialEntries={[path]}>
          <Address />
          <AccountArea
            api="http://api"
            token={async () => "tok"}
            account={account}
            onSignOut={() => undefined}
            onEverywhereSignOut={() => undefined}
          />
        </MemoryRouter>
      </FeaturesProvider>,
    );
  const index = () => screen.findByRole("navigation", { name: "Abschnitte von Konto" });

  it("US-ONB-09 with achievement_views off the index has no row Erfolge and asks nothing of /achievements", async () => {
    fakeServer();
    showWith("/account", { achievement_views: false });
    const list = await index();
    await within(list).findByRole("link", { name: /^Erinnerungen/ });
    expect(within(list).queryByRole("link", { name: /^Erfolge/ })).toBeNull();
    const asked = vi.mocked(fetch).mock.calls.map(([u]) => new URL(String(u)).pathname);
    expect(asked.some((path) => path.startsWith("/achievements"))).toBe(false);
  });

  it("US-ONB-09 with achievement_views on the index has the row Erfolge", async () => {
    fakeServer();
    showWith("/account", { achievement_views: true });
    expect(await within(await index()).findByRole("link", { name: /^Erfolge/ })).toBeTruthy();
  });

  it("US-ONB-09 with achievement_views off the address /account/achievements leads to the index", async () => {
    fakeServer();
    showWith("/account/achievements", { achievement_views: false });
    await waitFor(() => expect(screen.getByTestId("address").textContent).toBe("/account"));
    expect(screen.queryByRole("heading", { level: 1, name: "Erfolge und Rückblick" })).toBeNull();
  });

  it("US-ONB-09 with achievement_views off the former anchor /account#erfolge does not land on the section", async () => {
    fakeServer();
    showWith("/account#erfolge", { achievement_views: false });
    await waitFor(() => expect(screen.getByTestId("address").textContent).toBe("/account"));
    expect(screen.queryByRole("heading", { level: 1, name: "Erfolge und Rückblick" })).toBeNull();
  });

  it("US-ONB-09 with achievement_views on the address /account/achievements opens the section Erfolge", async () => {
    fakeServer();
    showWith("/account/achievements", { achievement_views: true });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Erfolge und Rückblick" }),
    ).toBeTruthy();
    expect(screen.getByTestId("address").textContent).toBe("/account/achievements");
  });

  it("US-ONB-09 a switch state that is not sent counts as on: the index has the row Erfolge", async () => {
    fakeServer();
    showWith("/account", {});
    expect(await within(await index()).findByRole("link", { name: /^Erfolge/ })).toBeTruthy();
  });
});

describe("US-QS-15 Erfolge beside a pane (issue 1640)", () => {
  beforeEach(() => setViewportWidth(1024));
  afterEach(() => setViewportWidth(390));

  it("US-QS-15 SG-SHAPE-03 beside the index at 1024 px the rows of Erfolge are one grouped list, not columns by the window", async () => {
    fakeServer();
    show("/account/achievements");
    const row = await screen.findByRole("link", { name: /^Erfolge(?! und)/ });
    // The pane beside the index is no card itself, so the group keeps its card surface there (`not-flat:`, SG-SHAPE-06).
    const group = row.closest(String.raw`.not-flat\:rounded-card`) as HTMLElement;
    expect(group.closest("[data-flat-groups]")).toBeNull();
    const year = screen.getByRole("link", { name: /^Jahresrückblick/ });
    expect(group.contains(year)).toBe(true);
    expect(row.closest(".grid")).toBeNull();
    expect(row.className.split(" ")).toContain("rounded-none");
  });
});

describe("US-ACH-02 · US-ONB-07 the note of the first plant on Erfolge closes for the account (F-0290)", () => {
  const NOTE = "achievements_first_plant";
  /** An account without a plant; like the real server, this one keeps the dismissal of the note for the account. */
  function withoutPlant() {
    const dismissed: string[] = [];
    fakeServer();
    const rest = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/onboarding/hints")
        return response(200, { hint: dismissed.includes(NOTE) ? null : NOTE, guideEnded: false });
      if (path.startsWith("/onboarding/hints/")) {
        const { state } = JSON.parse(String(init?.body)) as { state: string };
        if (state === "dismissed") dismissed.push(path.split("/").at(-1) ?? "");
        return response(200, {});
      }
      if (path === "/achievements")
        return response(200, {
          calmMode: false,
          earnedCount: 0,
          firstStep: { key: "first-measurement-photo.next", specimenId: null, specimenName: null },
          groups: [
            {
              group: "care",
              earned: [],
              open: [
                {
                  id: "through-dormancy",
                  isNew: false,
                  earnedOn: null,
                  specimenId: null,
                  specimenName: null,
                  nextStep: null,
                  missing: "no_specimen",
                },
              ],
            },
          ],
        });
      return rest?.(url, init) ?? response(404, {});
    });
    return dismissed;
  }

  /** "Erfolge" drawn with the answer about the note and its code in hand, as after a first visit (issue 3275). */
  async function opened() {
    const client = createQueryClient();
    await prefetchHints(client, "http://api", async () => "tok", [NOTE]);
    return show("/account/achievements", { client });
  }

  it("US-ACH-02 · US-ONB-07 F-0290 the note has 'Pflanze anlegen' and an X; closing stores it, it does not return and the rows stay", async () => {
    const dismissed = withoutPlant();
    const view = await opened();
    const note = await screen.findByRole("status", { name: "Hinweis" });
    expect(within(note).getByText("Lege deine erste Pflanze an.")).toBeTruthy();
    expect(within(note).getByRole("link", { name: "Pflanze anlegen" })).toBeTruthy();
    await userEvent.click(within(note).getByRole("button", { name: "Hinweis schließen" }));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull());
    expect(dismissed).toEqual([NOTE]);
    expect(screen.getByRole("link", { name: /^Erfolge(?! und)/ })).toBeTruthy();
    view.unmount();
    await opened();
    await screen.findByRole("link", { name: /^Erfolge(?! und)/ });
    expect(screen.queryByText("Lege deine erste Pflanze an.")).toBeNull();
  });
});

/** Every topic page: its address, its name and the name of its section (US-QS-17, SG-NAV-04). */
const TOPIC_PAGES = [
  ["/account/settings/notifications", "Benachrichtigungen", "Einstellungen"],
  ["/account/settings/privacy", "Datenschutz und Empfehlungen", "Einstellungen"],
  ["/account/settings/style", "Wie nutzt du die App?", "Einstellungen"],
  ["/account/settings/control", "Bedienung", "Einstellungen"],
  ["/account/achievements/earned", "Erfolge", "Erfolge und Rückblick"],
  ["/account/achievements/rhythm", "Pflegerhythmus", "Erfolge und Rückblick"],
  [
    "/account/achievements/year",
    `Jahresrückblick ${new Date().getFullYear()}`,
    "Erfolge und Rückblick",
  ],
  ["/account/reminders/inbox", "Posteingang", "Erinnerungen"],
  ["/account/ai-clients/howto", "So verbindest du einen KI-Client", "KI-Clients"],
  ["/account/ai-clients/clients", "Verbundene KI-Clients", "KI-Clients"],
  ["/account/ai-clients/tasks", "Aufträge", "KI-Clients"],
  ["/account/ai-clients/drafts", "Entwürfe", "KI-Clients"],
  ["/account/ai-clients/log", "Protokoll", "KI-Clients"],
  ["/account/functions/wishlist", "Wunschliste", "Was die App kann"],
] as const;

/** The address a topic had while it was a sheet of its section; the sheet of a function was `fn-<id>`. */
const oldAddress = (page: string) => {
  const [, , section, topic] = page.split("/");
  return `/account/${section}?sheet=${section === "functions" ? "fn-" : ""}${topic}`;
};

describe("US-QS-17 · SG-NAV-04 a topic that is read or switches at once is a page of Konto", () => {
  afterEach(() => setViewportWidth(390));

  const address = () => screen.getByTestId("address").textContent;
  const headings = () => screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent);

  it.each(TOPIC_PAGES)(
    "US-QS-17 · SG-HEAD-04 a cold start on %s shows the one h1 '%s' and the way back to %s",
    (path, name, section) => {
      fakeServer();
      show(path, { overview: true });
      // Before any answer: the name and the way back do not wait for data.
      expect(headings()).toEqual([name]);
      expect(screen.getByRole("button", { name: `Zurück zu ${section}` })).toBeTruthy();
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );

  it.each(TOPIC_PAGES)(
    "US-QS-17 · P-10 the old sheet address of %s leads to the page",
    async (path, name) => {
      fakeServer();
      show(oldAddress(path), { overview: true });
      await screen.findByRole("heading", { level: 1, name });
      expect(address()).toBe(path);
      expect(screen.getByTestId("search").textContent).toBe("");
    },
  );

  it.each(["/account/reminders/devices", "/account/reminders?sheet=devices"])(
    "US-QS-17 · US-MON-08 while push is not set up there is no page of devices: %s leads to Erinnerungen",
    async (path) => {
      fakeServer();
      show(path);
      await waitFor(() => expect(address()).toBe("/account/reminders"));
      expect(headings()).toEqual(["Erinnerungen"]);
    },
  );

  it.each([
    ["/account/ai-clients/log", { ai: false }],
    ["/account/achievements/earned", { achievement_views: false }],
  ] as const)(
    "US-QS-17 · US-ONB-09 %s leads to the index while its section is off",
    async (path, features) => {
      fakeServer();
      render(
        <FeaturesProvider features={features}>
          <MemoryRouter initialEntries={[path]}>
            <Address />
            <AccountArea
              api="http://api"
              token={async () => "tok"}
              account={account}
              onSignOut={() => undefined}
              onEverywhereSignOut={() => undefined}
            />
          </MemoryRouter>
        </FeaturesProvider>,
      );
      await waitFor(() => expect(address()).toBe("/account"));
    },
  );

  it("US-QS-17 · P-10 without the overview the page of a function leads to the index", async () => {
    fakeServer();
    show("/account/functions/wishlist");
    await waitFor(() => expect(address()).toBe("/account"));
  });

  it("US-QS-32 · US-QS-17 · SG-NAV-05 an old sheet address leaves no entry of its own: Back leaves the page for where it came from", async () => {
    fakeServer();
    const BrowserBack = () => {
      const navigate = useNavigate();
      return <button onClick={() => void navigate(-1)}>Browser zurück</button>;
    };
    render(
      <MemoryRouter
        initialEntries={["/account", "/account/settings?sheet=privacy"]}
        initialIndex={1}
      >
        <Address />
        <BrowserBack />
        <AccountArea
          api="http://api"
          token={async () => "tok"}
          account={account}
          onSignOut={() => undefined}
          onEverywhereSignOut={() => undefined}
        />
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { level: 1, name: "Datenschutz und Empfehlungen" });
    await userEvent.click(screen.getByText("Browser zurück"));
    await waitFor(() => expect(address()).toBe("/account"));
    expect(screen.queryByRole("heading", { name: "Datenschutz und Empfehlungen" })).toBeNull();
  });

  it("US-QS-17 · US-QS-08 · SG-NAV-05 a row opens its page, the chevron goes back and the row has the focus again", async () => {
    fakeServer();
    await import("@/shared/platform/routing/route-focus/focus-moves");
    render(
      <MemoryRouter initialEntries={["/account/settings"]}>
        <Address />
        <RouteFocus titleOf={viewTitle} />
        <AccountArea
          api="http://api"
          token={async () => "tok"}
          account={account}
          onSignOut={() => undefined}
          onEverywhereSignOut={() => undefined}
        />
      </MemoryRouter>,
    );
    const name = "Datenschutz und Empfehlungen";
    const row = () => screen.findByRole("link", { name: new RegExp(`^${name}`) });
    await userEvent.click(await row());
    const heading = await screen.findByRole("heading", { level: 1, name });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(address()).toBe("/account/settings/privacy");
    expect(document.title).toContain(name);
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Einstellungen" }));
    expect(address()).toBe("/account/settings");
    const back = await row();
    await waitFor(() => expect(document.activeElement).toBe(back));
  });

  it("US-QS-17 · US-QS-15 from 1280 px the index stays beside a topic page, with its section marked", async () => {
    setViewportWidth(1280);
    fakeServer();
    show("/account/settings/privacy");
    const index = await screen.findByRole("navigation", { name: "Abschnitte von Konto" });
    const marked = await within(index).findByRole("link", { name: /^Einstellungen/ });
    expect(marked.getAttribute("aria-current")).toBe("page");
    expect(headings()).toEqual(["Datenschutz und Empfehlungen"]);
  });
});
