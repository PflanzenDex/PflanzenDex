// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FeaturesProvider } from "@/shared/data";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";
import { AccountIndex } from "./account-index";

// The install offer of the browser is set per test (US-QS-28); the store itself is tested in install-prompt.test.ts.
const install = vi.hoisted(() => ({ offer: "none" as "promptable" | "ios-guide" | "none" }));
vi.mock("@/shared/platform/device/service-worker/install-prompt", () => ({
  useInstallOffer: () => install.offer,
  useInstallRefused: () => false,
  promptInstall: async () => "accepted",
}));

const account = {
  id: "1",
  email: "lena@example.test",
  displayName: "Lena",
  timeZone: null,
  emailConfirmed: true,
  mayShareWithFriends: true,
};
const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

type Answers = {
  profile?: unknown;
  achievements?: unknown;
  connections?: unknown;
  /** The state of the account deletion (US-ACC-04); `null` is a failed read. */
  deletion?: unknown;
};

function fakeServer(a: Answers = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      const fail = () => json(500, { error: { code: "server.error", text: "x" } });
      if (path === "/account/profile")
        return a.profile === null
          ? fail()
          : json(
              200,
              a.profile ?? {
                displayName: "Lena",
                timeZone: "Europe/Berlin",
                notifications: { phase: true, swap: false },
              },
            );
      if (path === "/achievements")
        return a.achievements === null
          ? fail()
          : json(200, a.achievements ?? { calmMode: false, earnedCount: 3 });
      if (path === "/ai/connections")
        return a.connections === null
          ? fail()
          : json(
              200,
              a.connections ?? {
                connections: [
                  { id: "a", revokedAt: null },
                  { id: "b", revokedAt: "x" },
                ],
              },
            );
      if (path === "/account/deletion")
        return a.deletion === null ? fail() : json(200, a.deletion ?? { requested: false });
      return json(404, {});
    }),
  );
}

const show = (
  props: {
    signOut?: () => void;
    everywhere?: () => void;
    busy?: boolean;
    ai?: boolean;
    achievements?: boolean;
    current?: "settings";
    /** The display name of the account (`null`: none is set, the row falls back to the e-mail). */
    name?: string | null;
    error?: string;
    everywhereError?: string;
    /** The role of the account: it decides whether the rows Prüfliste and Betreiber stand in the list (US-QS-32). */
    roles?: { reviewer?: boolean; operator?: boolean };
  } = {},
) =>
  render(
    <FeaturesProvider
      features={{
        social: true,
        ai: props.ai ?? true,
        recommendations: false,
        achievement_views: props.achievements ?? true,
      }}
    >
      <MemoryRouter initialEntries={["/account"]}>
        <AccountIndex
          api="http://api"
          token={async () => "tok"}
          account={{
            ...account,
            ...(props.name !== undefined ? { displayName: props.name } : {}),
            ...props.roles,
          }}
          current={props.current}
          hasOverview
          onSignOut={props.signOut ?? (() => undefined)}
          onEverywhereSignOut={props.everywhere ?? (() => undefined)}
          everywhereBusy={props.busy ?? false}
          {...(props.error ? { error: props.error } : {})}
          {...(props.everywhereError ? { everywhereError: props.everywhereError } : {})}
        />
      </MemoryRouter>
    </FeaturesProvider>,
  );

beforeAll(() => setViewportWidth(1024)); // the dialog; the sheet of a phone is the same content (jsdom has no pointer capture)
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeAll(() => setViewportWidth(1024));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const index = () => screen.getByRole("navigation", { name: "Abschnitte von Konto" });
/** A named group of the index: a section of the grouped list (SG-SHAPE-03). */
const group = (name: string) => within(index()).getByRole("region", { name });
const names = (el: HTMLElement, role: "link" | "button" = "link") =>
  within(el)
    .getAllByRole(role)
    .map((x) => x.textContent?.trim() ?? "");

describe("US-QS-32 · SG-SHAPE-03 · issue 2053 the index of Konto is a set of grouped lists", () => {
  it("US-QS-32 the profile row stands as its own group on top, with the initial, the name and the e-mail", async () => {
    fakeServer();
    show();
    const row = within(index()).getByRole("link", { name: /Lena.*lena@example\.test/ });
    expect(row.getAttribute("href")).toBe("/account/profile");
    const first = index().querySelector("section");
    expect(first?.contains(row)).toBe(true);
    expect(first?.querySelectorAll("li")).toHaveLength(1);
    await screen.findByRole("link", { name: /^Einstellungen/ });
  });

  it("US-QS-32 · issue 2053 the groups follow in the order Konto, Daten, App and Abmelden stands alone at the end", async () => {
    fakeServer();
    show();
    await screen.findByRole("link", { name: /^Erfolge/ });
    const sections = [...index().querySelectorAll(":scope > div > section")];
    const labels = sections.map((s) => s.querySelector("h2")?.textContent ?? "");
    expect(labels).toEqual(["", "Konto", "Daten", "App", ""]);
    expect(names(group("Konto"))).toEqual([
      expect.stringMatching(/^Einstellungen/),
      expect.stringMatching(/^Erinnerungen/),
      expect.stringMatching(/^Erfolge/),
      expect.stringMatching(/^KI-Clients/),
    ]);
    expect(names(group("Daten"))).toEqual(["Daten und Datenschutz"]);
    expect(names(group("App"))).toEqual(["Was die App kann", "Neu in PflanzenDéx"]);
    const last = sections.at(-1) as HTMLElement;
    expect(names(last, "button")).toEqual([
      "Abmelden",
      "Auf allen Geräten abmelden auch andere Handys und Browser",
    ]);
  });

  it("US-QS-32 · SG-SHAPE-07 the groups stand 24 px apart, the rows of a group joined by hairlines", () => {
    show();
    const sections = index().firstElementChild;
    expect(sections?.className).toContain("gap-6");
    expect(sections?.className).toContain("flex-col");
    const row = within(index()).getByRole("link", { name: /Lena/ }).closest("li");
    expect(row?.className).toContain("before:bg-border");
  });

  it("US-QS-32 · issue 2053 Abmelden is a red row without a chevron, and no page row of another group follows it", async () => {
    fakeServer();
    show();
    const button = await screen.findByRole("button", { name: "Abmelden" });
    expect(button.querySelector("svg")).toBeNull();
    expect(screen.getByText("Abmelden").className).toContain("text-destructive");
    const sections = [...index().querySelectorAll(":scope > div > section")];
    const last = sections.at(-1) as HTMLElement;
    expect(last.contains(button)).toBe(true);
    expect(within(last).queryAllByRole("link")).toHaveLength(0);
  });

  it("US-QS-17 each section row shows its current value after its name", async () => {
    fakeServer();
    show();
    const value = (name: RegExp, text: string) =>
      waitFor(() =>
        expect(within(index()).getByRole("link", { name }).textContent).toContain(text),
      );
    // The profile has its own row on top (name and e-mail); the row Einstellungen carries the time zone only (issue 2014).
    await value(/^Einstellungen/, "Europe/Berlin");
    expect(within(index()).getByRole("link", { name: /^Einstellungen/ }).textContent).not.toContain(
      "Lena",
    );
    await value(/^Erinnerungen/, "im Posteingang");
    await value(/^Erfolge/, "3");
    await value(/^KI-Clients/, "1");
  });

  it("US-QS-17 the row of the open section is marked by aria-current beside the index", async () => {
    fakeServer();
    show({ current: "settings" });
    const current = await screen.findByRole("link", { name: /^Einstellungen/ });
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(current.textContent).toContain("Einstellungen");
    expect(
      screen.getByRole("link", { name: "Daten und Datenschutz" }).getAttribute("aria-current"),
    ).toBeNull();
  });

  it("US-QS-17 the rows keep their ids: Back from a section returns the focus to the row", async () => {
    fakeServer();
    show();
    expect((await screen.findByRole("link", { name: /^Einstellungen/ })).id).toBe(
      "konto-row-settings",
    );
    expect(screen.getByRole("link", { name: "Daten und Datenschutz" }).id).toBe("konto-row-data");
  });
});

describe("US-QS-32 · issue 2800 · SG-STATE-03 a row whose summary failed shows no value and no retry under it", () => {
  it("US-QS-32 · P-08 · issue 2800 the failed rows are still links, with no value, no dash and no Nicht geladen", async () => {
    fakeServer({ profile: null, achievements: null, connections: null, deletion: null });
    show();
    for (const name of [/^Einstellungen/, /^Erinnerungen/, /^Erfolge/, /^KI-Clients/]) {
      const row = await screen.findByRole("link", { name });
      // The row waits for its answer, then stays without a value: its name is the whole text.
      await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThanOrEqual(3));
      expect(row.textContent).not.toMatch(/Nicht geladen|unbekannt|–|—/);
    }
    expect(screen.getByRole("link", { name: /^Einstellungen/ }).textContent?.trim()).toBe(
      "Einstellungen",
    );
    expect(screen.getByRole("link", { name: /^KI-Clients/ }).textContent?.trim()).toBe(
      "KI-Clients",
    );
  });

  it("US-QS-32 · issue 2800 a failed row offers no Erneut versuchen under it: the page behind the row shows the error with its retry", async () => {
    fakeServer({ profile: null, achievements: null, connections: null });
    show();
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThanOrEqual(3));
    await screen.findByRole("link", { name: /^Erfolge/ });
    expect(screen.queryByRole("button", { name: /Erneut versuchen/ })).toBeNull();
    expect(screen.queryByText(/Nicht geladen/)).toBeNull();
  });

  it("US-QS-32 the value appears once the request answers again", async () => {
    fakeServer({ profile: null });
    const view = show();
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThanOrEqual(3));
    expect(screen.getByRole("link", { name: /^Einstellungen/ }).textContent?.trim()).toBe(
      "Einstellungen",
    );
    view.unmount();
    fakeServer();
    show();
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /^Einstellungen/ }).textContent).toContain(
        "Europe/Berlin",
      ),
    );
  });

  it("US-QS-32 · F-0315 a new account without a saved zone reads Zeitzone vom Gerät when the device gives one", async () => {
    fakeServer({
      profile: { displayName: "Lena", timeZone: null, notifications: { phase: true } },
    });
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: "Europe/Berlin",
    } as Intl.ResolvedDateTimeFormatOptions);
    try {
      show();
      await waitFor(() =>
        expect(screen.getByRole("link", { name: /^Einstellungen/ }).textContent).toContain(
          "Zeitzone vom Gerät",
        ),
      );
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("US-QS-32 · Q08 a device without a zone reads Zeitzone unbekannt, the label kept (P-08)", async () => {
    fakeServer({
      profile: { displayName: "Lena", timeZone: null, notifications: { phase: true } },
    });
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: undefined,
    } as unknown as Intl.ResolvedDateTimeFormatOptions);
    try {
      show();
      await waitFor(() =>
        expect(screen.getByRole("link", { name: /^Einstellungen/ }).textContent).toContain(
          "Zeitzone unbekannt",
        ),
      );
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("US-QS-32 · issue 2014 the profile row shows the display name as stored, and the e-mail when none is stored", async () => {
    fakeServer({
      profile: { displayName: "Lena Neu", timeZone: "Europe/Berlin", notifications: {} },
    });
    show();
    await screen.findByRole("link", { name: /Lena Neu.*lena@example\.test/ });
    cleanup();
    fakeServer({ profile: { displayName: null, timeZone: "Europe/Berlin", notifications: {} } });
    show({ name: null });
    const row = await screen.findByRole("link", { name: /lena@example\.test/ });
    expect(row.getAttribute("href")).toBe("/account/profile");
  });

  it("US-QS-17 · US-ACH-08 calm mode hides the row Erfolge, the function ai hides KI-Clients", async () => {
    fakeServer({ achievements: { calmMode: true } });
    show({ ai: false });
    await screen.findByRole("link", { name: /^Einstellungen.*Europe\/Berlin/ });
    expect(screen.queryByRole("link", { name: /^Erfolge/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /^KI-Clients/ })).toBeNull();
  });
});

describe("US-ACC-04 · issue 2056 the row Daten und Datenschutz names a pending deletion", () => {
  it("US-ACC-04 while the deletion is requested its row says Löschung am 21.11.2026", async () => {
    fakeServer({
      deletion: {
        requested: true,
        requestedAt: "2026-11-14T10:00:00.000Z",
        dueAt: "2026-11-21T10:00:00.000Z",
      },
    });
    show();
    const row = screen.getByRole("link", { name: /^Daten und Datenschutz/ });
    await waitFor(() => expect(row.textContent).toContain("Löschung am 21.11.2026"));
  });

  it("US-ACC-04 without a request the row has no second line, and a state that cannot be read adds none (issue 2800)", async () => {
    fakeServer();
    show();
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThanOrEqual(3));
    const row = screen.getByRole("link", { name: /^Daten und Datenschutz/ });
    expect(row.textContent?.trim()).toBe("Daten und Datenschutz");
    cleanup();
    fakeServer({ deletion: null });
    show();
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThanOrEqual(3));
    expect(screen.getByRole("link", { name: /^Daten und Datenschutz/ }).textContent?.trim()).toBe(
      "Daten und Datenschutz",
    );
  });
});

describe("US-ACC-01 · Q-154 · issue 2057 signing out needs no dialog", () => {
  it("US-ACC-01 Abmelden signs out at once: no dialog opens", async () => {
    fakeServer();
    const signOut = vi.fn();
    show({ signOut });
    await userEvent.click(screen.getByRole("button", { name: "Abmelden" }));
    expect(signOut).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("US-ACC-01 · Q-154 Auf allen Geräten abmelden is a second row that says what it also signs out, and runs at once", async () => {
    fakeServer();
    const everywhere = vi.fn();
    show({ everywhere });
    const row = screen.getByRole("button", { name: /^Auf allen Geräten abmelden/ });
    expect(row.textContent).toContain("auch andere Handys und Browser");
    expect(row.querySelector("svg")).toBeNull();
    await userEvent.click(row);
    expect(everywhere).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-ACC-01 while signing out on all devices runs, its row says so, keeps the focus and a press does nothing", async () => {
    fakeServer();
    const everywhere = vi.fn();
    show({ everywhere, busy: true });
    const row = screen.getByRole("button", { name: /^Auf allen Geräten abmelden/ });
    expect(row.textContent).toContain("Wird abgemeldet");
    row.focus();
    await userEvent.click(row);
    expect(everywhere).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(row);
  });

  it("US-ACC-01 the row of signing out on all devices is not busy before a press", () => {
    show();
    const row = screen.getByRole("button", { name: /^Auf allen Geräten abmelden/ });
    expect(row.textContent).not.toContain("Wird abgemeldet");
  });

  it("US-ACC-01 · SG-COLOR-04 a failed sign-out is drawn in the error tone with its mark, and Abmelden stays the retry", async () => {
    fakeServer();
    const signOut = vi.fn();
    show({
      signOut,
      error: "Abmelden hat nicht geklappt: Die Anmeldung ist gerade nicht erreichbar.",
    });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Abmelden hat nicht geklappt");
    expect(alert.className).toContain("border-destructive");
    expect(alert.className).not.toMatch(/warning/);
    expect(alert.querySelector("svg")).not.toBeNull();
    expect(within(alert).queryByRole("button")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Abmelden" }));
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("US-ACC-01 · SG-STATE-03 · issue 2065 a failed sign-out on all devices offers Erneut versuchen in place, and the click repeats it", async () => {
    fakeServer();
    const everywhere = vi.fn();
    show({
      everywhere,
      everywhereError:
        "Abmelden auf allen Geräten hat nicht geklappt. Versuche es gleich noch einmal.",
    });
    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("border-destructive");
    await userEvent.click(within(alert).getByRole("button", { name: "Erneut versuchen" }));
    expect(everywhere).toHaveBeenCalledOnce();
  });
});

describe("US-DEV-06 the row Neu in PflanzenDéx", () => {
  it("US-DEV-06 the App group has a row that opens the page Neu in PflanzenDéx", async () => {
    fakeServer();
    show();
    const link = await screen.findByRole("link", { name: "Neu in PflanzenDéx" });
    expect(link.getAttribute("href")).toBe("/account/news");
    expect(group("App").contains(link)).toBe(true);
  });
});

describe("US-QS-32 the rows of the roles: Prüfliste and Betreiber are rows of Konto, no tabs (SG-NAV-01)", () => {
  it("US-QS-32 a plain keeper gets neither row nor a group Verwaltung", async () => {
    fakeServer();
    show();
    await screen.findByRole("button", { name: "Abmelden" });
    expect(within(index()).queryByRole("link", { name: "Prüfliste" })).toBeNull();
    expect(within(index()).queryByRole("link", { name: "Betreiber" })).toBeNull();
    expect(within(index()).queryByRole("region", { name: "Verwaltung" })).toBeNull();
  });

  it("US-QS-32 a reviewer gets the row Prüfliste to /review, an operator the row Betreiber to /operator; each only with its role", async () => {
    fakeServer();
    show({ roles: { reviewer: true } });
    expect(
      (await within(index()).findByRole("link", { name: "Prüfliste" })).getAttribute("href"),
    ).toBe("/review");
    expect(within(index()).queryByRole("link", { name: "Betreiber" })).toBeNull();
    cleanup();
    show({ roles: { operator: true } });
    expect(
      (await within(index()).findByRole("link", { name: "Betreiber" })).getAttribute("href"),
    ).toBe("/operator");
    expect(within(index()).queryByRole("link", { name: "Prüfliste" })).toBeNull();
  });

  it("US-QS-32 the role rows stand as the group Verwaltung after Daten and before App, in the order Prüfliste, Betreiber", async () => {
    fakeServer();
    show({ roles: { reviewer: true, operator: true } });
    const verwaltung = await screen.findByRole("region", { name: "Verwaltung" });
    expect(names(verwaltung)).toEqual(["Prüfliste", "Betreiber"]);
    const order = [...index().querySelectorAll(":scope > div > section")];
    expect(order.indexOf(group("Daten"))).toBeLessThan(order.indexOf(verwaltung));
    expect(order.indexOf(verwaltung)).toBeLessThan(order.indexOf(group("App")));
  });

  it("US-QS-32 a role row looks like a section row: a link with a chevron, no current mark on the index", async () => {
    fakeServer();
    show({ roles: { reviewer: true, operator: true } });
    const section = await screen.findByRole("link", { name: "Daten und Datenschutz" });
    for (const name of ["Prüfliste", "Betreiber"]) {
      const row = screen.getByRole("link", { name });
      expect(row.className).toBe(section.className);
      expect(row.querySelector("svg[aria-hidden='true']")).not.toBeNull();
      expect(row.getAttribute("aria-current")).toBeNull();
    }
  });
});

describe("US-ONB-09 the keeper's switch achievement_views in the index", () => {
  it("US-ONB-09 with achievement_views off the index has no row Erfolge and asks nothing of /achievements", async () => {
    fakeServer();
    show({ achievements: false });
    await waitFor(() =>
      expect(within(index()).getByRole("link", { name: /^Einstellungen/ }).textContent).toContain(
        "Europe/Berlin",
      ),
    );
    expect(within(index()).queryByRole("link", { name: /^Erfolge/ })).toBeNull();
    const asked = vi.mocked(fetch).mock.calls.map(([u]) => new URL(String(u)).pathname);
    expect(asked.some((path) => path.startsWith("/achievements"))).toBe(false);
  });

  it("US-ONB-09 with achievement_views on the index has the row Erfolge with its count", async () => {
    fakeServer();
    show({ achievements: true });
    const row = await screen.findByRole("link", { name: /^Erfolge/ });
    await waitFor(() => expect(row.textContent).toContain("3"));
  });
});

describe("US-QS-32 the row Erinnerungen while push is not set up", () => {
  it("US-QS-32 reads im Posteingang while a reminder is on and never an", async () => {
    fakeServer();
    show();
    const row = await screen.findByRole("link", { name: /^Erinnerungen/ });
    await waitFor(() => expect(within(row).getByText("im Posteingang")).toBeTruthy());
    expect(within(row).queryByText("an")).toBeNull();
  });

  it("US-QS-32 reads aus while every occasion is off", async () => {
    fakeServer({
      profile: {
        displayName: "Lena",
        timeZone: "Europe/Berlin",
        notifications: { phase: false, swap: false },
      },
    });
    show();
    const row = await screen.findByRole("link", { name: /^Erinnerungen/ });
    await waitFor(() => expect(within(row).getByText("aus")).toBeTruthy());
  });
});

describe("US-QS-28 the install row of the index", () => {
  it("US-QS-28 with the install on offer the row App installieren stands in the group App, above Abmelden", async () => {
    install.offer = "promptable";
    fakeServer();
    show();
    const entry = await screen.findByRole("button", { name: "App installieren" });
    expect(group("App").contains(entry)).toBe(true);
    const signOut = screen.getByRole("button", { name: "Abmelden" });
    expect(entry.compareDocumentPosition(signOut) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("US-QS-28 on Safari on an iPhone or iPad the index shows the guide row in place of the install row", async () => {
    install.offer = "ios-guide";
    fakeServer();
    show();
    expect(await screen.findByText("App auf den Home-Bildschirm legen")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "App installieren" })).toBeNull();
  });

  it("US-QS-28 with no offer the index has no install row and the group App keeps its two rows", async () => {
    install.offer = "none";
    fakeServer();
    show();
    expect(within(index()).queryByRole("button", { name: "App installieren" })).toBeNull();
    expect(names(group("App"))).toHaveLength(2);
    expect(within(index()).getByRole("button", { name: "Abmelden" })).toBeTruthy();
  });
});

describe("US-QS-30 signing out on all devices needs a connection", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · offline the row is inactive and says why, and a press signs nothing out; online it runs", async () => {
    fakeServer();
    const everywhere = vi.fn();
    const signOut = vi.fn();
    show({ everywhere, signOut });
    const row = screen.getByRole("button", { name: /^Auf allen Geräten abmelden/ });
    goOffline();
    expectInactiveOffline(row);
    await userEvent.click(row);
    expect(everywhere).not.toHaveBeenCalled();
    // "Abmelden" is the sign-out of this device and stays active.
    expect(screen.getByRole("button", { name: "Abmelden" }).hasAttribute("aria-disabled")).toBe(
      false,
    );
    goOnline();
    await userEvent.click(row);
    expect(everywhere).toHaveBeenCalledOnce();
  });

  it("US-QS-30 · offline the retry of a failed sign-out on all devices is inactive too", async () => {
    fakeServer();
    const everywhere = vi.fn();
    show({ everywhere, everywhereError: "Das Abmelden auf allen Geräten hat nicht geklappt." });
    const retry = within(screen.getByRole("alert")).getByRole("button");
    goOffline();
    expectInactiveOffline(retry);
    await userEvent.click(retry);
    expect(everywhere).not.toHaveBeenCalled();
  });
});
