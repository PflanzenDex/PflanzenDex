// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FeaturesProvider } from "@/shared/data";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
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

type Answers = { profile?: unknown; achievements?: unknown; connections?: unknown };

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
          account={{ ...account, ...props.roles }}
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

describe("US-QS-17 the index of Konto", () => {
  it("US-QS-17 shows the profile row, a row per section with its current value and Abmelden …", async () => {
    fakeServer();
    show();
    const list = screen.getByRole("navigation", { name: "Abschnitte von Konto" });
    expect(within(list).getByRole("link", { name: /Lena.*lena@example\.test/ })).toBeTruthy();
    const value = (name: RegExp, text: string) =>
      waitFor(() => expect(within(list).getByRole("link", { name }).textContent).toContain(text));
    await value(/^Einstellungen/, "Lena · Europe/Berlin");
    await value(/^Erinnerungen/, "im Posteingang");
    await value(/^Erfolge/, "3");
    await value(/^KI-Clients/, "1");
    expect(within(list).getByRole("link", { name: "Nutzungsdaten" })).toBeTruthy();
    expect(within(list).getByRole("link", { name: "Was die App kann" })).toBeTruthy();
    expect(within(list).getByRole("link", { name: "Meine Daten" })).toBeTruthy();
    expect(within(list).getByRole("button", { name: "Abmelden …" })).toBeTruthy();
  });

  it("US-QS-32 Abmelden … is a button without a chevron: it acts in place and opens a confirmation, no view (F-0098)", async () => {
    show();
    const button = await screen.findByRole("button", { name: "Abmelden …" });
    expect(button.querySelector("svg")).toBeNull();
    expect(button.className).toContain("border-transparent");
  });

  it("US-QS-17 · issue 1099 the rows bleed into the gutter by their bar and padding, so their content lines up with the heading", async () => {
    show();
    const list = screen
      .getByRole("navigation", { name: "Abschnitte von Konto" })
      .querySelector("ul");
    expect(list?.className).toContain("-mx-[calc(0.75rem+4px)]");
    const row = await screen.findByRole("button", { name: "Abmelden …" });
    // The bleed is the row's 4 px bar plus its 0.75 rem padding.
    expect(row.className).toContain("border-l-4");
    expect(row.className).toContain("px-3");
  });

  it("US-QS-12 · SG-SHAPE-02 · issue 2692 in forced colors a row has one whole border and the row radius, no 4 px bar, and the list leaves no box beyond the page", async () => {
    show();
    const list = screen
      .getByRole("navigation", { name: "Abschnitte von Konto" })
      .querySelector("ul");
    // The bleed of the list is an effect of the 4 px bar; without the bar the border box stays on the page, and the rows do not touch.
    expect(list?.className).toContain("forced-colors:mx-0");
    expect(list?.className).toContain("forced-colors:gap-1");
    const link = await screen.findByRole("link", { name: /^Einstellungen/ });
    const button = screen.getByRole("button", { name: "Abmelden …" });
    for (const row of [link, button]) {
      // A transparent border is painted in forced colors: the whole border replaces the bar, with the radius of a row (SG-SHAPE-02).
      expect(row.className).toContain("forced-colors:rounded-xl");
      expect(row.className).toContain("forced-colors:border");
      expect(row.className).toContain("forced-colors:border-[color:ButtonText]");
      expect(row.className).not.toContain("rounded-pill");
    }
  });

  it("US-QS-12 · issue 2692 in forced colors the current row has a thicker border in Highlight, so the mark is not colour alone", () => {
    show({ current: "settings" });
    const current = screen.getByRole("link", { name: /^Einstellungen/ });
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(current.className).toContain("forced-colors:border-2");
    expect(current.className).toContain("forced-colors:border-[color:Highlight]");
    // The class merge keeps one border width and one colour for the forced-colors look: the current row's replace the row's.
    expect(current.className).not.toContain("forced-colors:border-[color:ButtonText]");
    expect(current.className.split(/\s+/)).not.toContain("forced-colors:border");
    const other = screen.getByRole("link", { name: /^Erinnerungen/ });
    expect(other.getAttribute("aria-current")).toBeNull();
    expect(other.className).not.toContain("forced-colors:border-2");
  });

  it("US-QS-12 · WCAG 2.4.7 · issue 2692 the focus ring of a row lies inside the row: the list reaches the screen's edge, where a ring outside is cut", async () => {
    show();
    const link = await screen.findByRole("link", { name: /^Einstellungen/ });
    const button = screen.getByRole("button", { name: "Abmelden …" });
    for (const row of [link, button]) {
      expect(row.className).toContain("focus-visible:ring-inset");
      expect(row.className).toContain("focus-visible:ring-offset-0");
      expect(row.className).not.toContain("focus-visible:ring-offset-2");
    }
  });

  it("US-QS-32 · P-08 a section whose request failed says Nicht geladen with its retry, never unbekannt", async () => {
    fakeServer({ profile: null, achievements: null, connections: null });
    show();
    for (const name of [/^Einstellungen/, /^Erinnerungen/, /^Erfolge/, /^KI-Clients/]) {
      await waitFor(() =>
        expect(screen.getByRole("link", { name }).textContent).toContain("Nicht geladen"),
      );
      expect(screen.getByRole("link", { name }).textContent).not.toContain("unbekannt");
    }
    expect(screen.getByRole("button", { name: "Erneut versuchen: Einstellungen" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Erneut versuchen: Erfolge und Rückblick" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Erneut versuchen: KI-Clients" })).toBeTruthy();
  });

  it("US-QS-32 the retry of a failed row asks its request again and the row shows the value", async () => {
    fakeServer({ profile: null });
    show();
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /^Einstellungen/ }).textContent).toContain(
        "Nicht geladen",
      ),
    );
    fakeServer();
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen: Einstellungen" }));
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /^Einstellungen/ }).textContent).toContain(
        "Lena · Europe/Berlin",
      ),
    );
    expect(screen.queryByRole("button", { name: "Erneut versuchen: Einstellungen" })).toBeNull();
  });

  it("US-QS-32 · F-0315 a new account without a saved zone reads Zeitzone vom Gerät when the device gives one, in both rows", async () => {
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
          "Lena · Zeitzone vom Gerät",
        ),
      );
      expect(screen.getByRole("link", { name: /^Einstellungen/ }).textContent).not.toMatch(
        /· unbekannt/,
      );
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("US-QS-32 · F-0315 a device without a zone reads Zeitzone unbekannt, the label kept (P-08)", async () => {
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
          "Lena · Zeitzone unbekannt",
        ),
      );
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("US-QS-32 · F-0315 an unknown name is named as such, never a bare unbekannt", async () => {
    fakeServer({ profile: { displayName: null, timeZone: "Europe/Berlin", notifications: {} } });
    show();
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /^Einstellungen/ }).textContent).toContain(
        "Name unbekannt · Europe/Berlin",
      ),
    );
  });

  it("US-QS-17 · US-ACH-08 calm mode hides the row Erfolge, the function ai hides KI-Clients", async () => {
    fakeServer({ achievements: { calmMode: true } });
    show({ ai: false });
    await screen.findByRole("link", { name: /^Einstellungen.*Lena/ });
    expect(screen.queryByRole("link", { name: /^Erfolge/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /^KI-Clients/ })).toBeNull();
  });

  it("US-QS-17 the row of the open section is marked by aria-current beside the index", async () => {
    fakeServer();
    show({ current: "settings" });
    const current = await screen.findByRole("link", { name: /^Einstellungen/ });
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(
      screen.getByRole("link", { name: /^Meine Daten/ }).getAttribute("aria-current"),
    ).toBeNull();
  });

  it("US-QS-17 Abmelden … opens a confirmation with Abmelden, Auf allen Geräten abmelden and a way to cancel", async () => {
    fakeServer();
    const signOut = vi.fn();
    const everywhere = vi.fn();
    show({ signOut, everywhere });
    await userEvent.click(screen.getByRole("button", { name: "Abmelden …" }));
    const dialog = await screen.findByRole("dialog", { name: "Abmelden?" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Auf allen Geräten abmelden" }),
    );
    expect(everywhere).toHaveBeenCalledOnce();
    await userEvent.click(within(dialog).getByRole("button", { name: "Abmelden" }));
    expect(signOut).toHaveBeenCalledOnce();
    await userEvent.click(within(dialog).getByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-32 · SG-COLOR-04 a failed sign-out is drawn in the error tone, with its mark and no warning token", async () => {
    fakeServer();
    show({ error: "Abmelden hat nicht geklappt: Die Anmeldung ist gerade nicht erreichbar." });
    await userEvent.click(screen.getByRole("button", { name: "Abmelden …" }));
    const dialog = await screen.findByRole("dialog", { name: "Abmelden?" });
    const alert = within(dialog).getByRole("alert");
    expect(alert.textContent).toContain("Abmelden hat nicht geklappt");
    expect(alert.className).toContain("border-destructive");
    expect(alert.className).not.toMatch(/warning/);
    expect(alert.querySelector("svg")).not.toBeNull();
    expect(within(alert).queryByRole("button")).toBeNull();
  });

  it("US-QS-32 · SG-STATE-03 a failed sign-out on all devices offers Erneut versuchen, and the click repeats that sign-out", async () => {
    fakeServer();
    const everywhere = vi.fn();
    show({
      everywhere,
      everywhereError:
        "Abmelden auf allen Geräten hat nicht geklappt. Versuche es gleich noch einmal.",
    });
    await userEvent.click(screen.getByRole("button", { name: "Abmelden …" }));
    const dialog = await screen.findByRole("dialog", { name: "Abmelden?" });
    const alert = within(dialog).getByRole("alert");
    expect(alert.className).toContain("border-destructive");
    expect(alert.className).not.toMatch(/warning/);
    await userEvent.click(within(alert).getByRole("button", { name: "Erneut versuchen" }));
    expect(everywhere).toHaveBeenCalledOnce();
  });

  it("US-QS-32 · SG-STATE-03 a failed sign-out on this device offers no Erneut versuchen: the dialog's own Abmelden is the retry", async () => {
    fakeServer();
    show({ error: "Abmelden hat nicht geklappt: Die Anmeldung ist gerade nicht erreichbar." });
    await userEvent.click(screen.getByRole("button", { name: "Abmelden …" }));
    const dialog = await screen.findByRole("dialog", { name: "Abmelden?" });
    expect(within(dialog).queryByRole("button", { name: "Erneut versuchen" })).toBeNull();
  });

  it("US-ACC-01 while signing out on all devices runs, its control is busy, keeps the focus and a press does nothing", async () => {
    fakeServer();
    const everywhere = vi.fn();
    show({ everywhere, busy: true });
    await userEvent.click(screen.getByRole("button", { name: "Abmelden …" }));
    const dialog = await screen.findByRole("dialog", { name: "Abmelden?" });
    const control = within(dialog).getByRole("button", { name: "Auf allen Geräten abmelden" });
    expect(control.getAttribute("aria-busy")).toBe("true");
    expect(control.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(control);
    expect(everywhere).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(control);
  });

  it("US-ACC-01 the control of signing out on all devices is not busy before a press", async () => {
    fakeServer();
    show();
    await userEvent.click(screen.getByRole("button", { name: "Abmelden …" }));
    const dialog = await screen.findByRole("dialog", { name: "Abmelden?" });
    const control = within(dialog).getByRole("button", { name: "Auf allen Geräten abmelden" });
    expect(control.getAttribute("aria-busy")).toBeNull();
    expect(control.getAttribute("aria-disabled")).toBeNull();
  });

  it("US-DEV-06 the index has a row that opens the page Neu in PflanzenDéx", async () => {
    fakeServer();
    show();
    const link = await screen.findByRole("link", { name: "Neu in PflanzenDéx" });
    expect(link.getAttribute("href")).toBe("/account/news");
  });
});

describe("US-QS-32 the rows of the roles: Prüfliste and Betreiber are rows of Konto, no tabs (SG-NAV-01)", () => {
  const list = () => screen.getByRole("navigation", { name: "Abschnitte von Konto" });
  const names = () =>
    within(list())
      .getAllByRole("link")
      .map((l) => l.textContent?.trim() ?? "");

  it("US-QS-32 a plain keeper gets neither row", async () => {
    fakeServer();
    show();
    await screen.findByRole("button", { name: "Abmelden …" });
    expect(within(list()).queryByRole("link", { name: "Prüfliste" })).toBeNull();
    expect(within(list()).queryByRole("link", { name: "Betreiber" })).toBeNull();
    expect(within(list()).queryByRole("group")).toBeNull();
  });

  it("US-QS-32 a reviewer gets the row Prüfliste to /review, an operator the row Betreiber to /operator; each only with its role", async () => {
    fakeServer();
    show({ roles: { reviewer: true } });
    expect(
      (await within(list()).findByRole("link", { name: "Prüfliste" })).getAttribute("href"),
    ).toBe("/review");
    expect(within(list()).queryByRole("link", { name: "Betreiber" })).toBeNull();
    cleanup();
    show({ roles: { operator: true } });
    expect(
      (await within(list()).findByRole("link", { name: "Betreiber" })).getAttribute("href"),
    ).toBe("/operator");
    expect(within(list()).queryByRole("link", { name: "Prüfliste" })).toBeNull();
  });

  it("US-QS-32 the role rows stand as their own group after the section rows and before Abmelden …, in the order Prüfliste, Betreiber", async () => {
    fakeServer();
    show({ roles: { reviewer: true, operator: true } });
    const group = await screen.findByRole("group", { name: "Verwaltung" });
    expect(
      within(group)
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Prüfliste", "Betreiber"]);
    const order = [
      ...within(list()).getAllByRole("link"),
      within(list()).getByRole("button", { name: "Abmelden …" }),
    ];
    const at = (name: string) => order.findIndex((el) => el.textContent?.trim() === name);
    expect(at("Meine Daten")).toBeLessThan(at("Prüfliste"));
    expect(at("Prüfliste")).toBeLessThan(at("Betreiber"));
    expect(at("Betreiber")).toBeLessThan(at("Abmelden …"));
    expect(names()).toContain("Prüfliste");
  });

  it("US-QS-32 · SG-SHAPE-07 the role group stands 24 px after the sections and 24 px before Abmelden …: one group gap, 24 px between sections", async () => {
    fakeServer();
    show({ roles: { reviewer: true, operator: true } });
    const group = await screen.findByRole("group", { name: "Verwaltung" });
    const item = group.closest("li");
    expect(item?.className.split(/\s+/)).toEqual(expect.arrayContaining(["my-6"]));
    // The group is a list item of the index between the last section row and the sign-out row, which stand without a gap of their own.
    const sections = within(list()).getByRole("link", { name: "Meine Daten" }).closest("li");
    expect(item?.previousElementSibling).toBe(sections);
    expect(item?.nextElementSibling?.querySelector("button")?.textContent).toBe("Abmelden …");
    expect(sections?.className ?? "").not.toMatch(/\bm[tb]-/);
    expect(item?.nextElementSibling?.className ?? "").not.toMatch(/\bm[tb]-/);
  });

  it("US-QS-32 a role row looks like a section row: the same row class, a chevron, no current mark on the index", async () => {
    fakeServer();
    show({ roles: { reviewer: true, operator: true } });
    const section = await screen.findByRole("link", { name: "Meine Daten" });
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
    const list = screen.getByRole("navigation", { name: "Abschnitte von Konto" });
    await waitFor(() =>
      expect(within(list).getByRole("link", { name: /^Einstellungen/ }).textContent).toContain(
        "Europe/Berlin",
      ),
    );
    expect(within(list).queryByRole("link", { name: /^Erfolge/ })).toBeNull();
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
  it("US-QS-28 with the install on offer the row App installieren sits above Abmelden …", async () => {
    install.offer = "promptable";
    fakeServer();
    show();
    const entry = await screen.findByRole("button", { name: "App installieren" });
    const signOut = screen.getByRole("button", { name: "Abmelden …" });
    expect(entry.compareDocumentPosition(signOut) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("US-QS-28 on Safari on an iPhone or iPad the index shows the guide row in place of the install row", async () => {
    install.offer = "ios-guide";
    fakeServer();
    show();
    expect(await screen.findByText("App auf den Home-Bildschirm legen")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "App installieren" })).toBeNull();
  });

  it("US-QS-28 with no offer the index has no install row and its list keeps its rows", async () => {
    install.offer = "none";
    fakeServer();
    show();
    const list = screen.getByRole("navigation", { name: "Abschnitte von Konto" });
    expect(within(list).queryByRole("button", { name: "App installieren" })).toBeNull();
    expect(within(list).getByRole("button", { name: "Abmelden …" })).toBeTruthy();
  });
});
