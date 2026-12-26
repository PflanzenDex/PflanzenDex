// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setCoarsePointer, setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";
import { currentTimeZone, setProfileTimeZone } from "../../shared/data";
import type { Account } from "../api/account-api";
import { ProfilePage } from "./profile-page";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

const ACCOUNT: Account = {
  id: "1",
  email: "anna@example.test",
  displayName: "Anna",
  timeZone: null,
  emailConfirmed: true,
  mayShareWithFriends: true,
};

const PROFILE = {
  displayName: "Anna",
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
  keyboardShortcuts: "plain" as const,
  motion: "system" as const,
};

type Put = { body: Record<string, unknown>; key: string | undefined };

function fakeServer(
  profile: unknown = PROFILE,
  save: (body: unknown) => Promise<Response> = (b) => response(200, b),
) {
  const puts: Put[] = [];
  // Like the API, a read after a save answers the saved profile.
  let stored = profile;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      if (new URL(String(url)).pathname !== "/account/profile") return response(404, {});
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        puts.push({ body, key: (init.headers as Record<string, string>)["Idempotency-Key"] });
        const answer = await save(body);
        if (answer.ok) stored = body;
        return answer;
      }
      return typeof stored === "number" ? response(stored, {}) : response(200, stored);
    }),
  );
  return puts;
}

function Where() {
  // A span, not an `<output>`: the output has the role "status", which the loading test counts.
  return <span data-testid="where">{useLocation().search}</span>;
}

/** The page inside the layer host of the account area; `sheet` opens the form, as `?sheet=profile` does. */
const show = (props: { sheet?: boolean; account?: Account; error?: string } = {}) =>
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={[props.sheet ? "/?sheet=profile" : "/"]}>
        <Where />
        <LayerHost>
          <ProfilePage
            api="http://api"
            token={token}
            account={props.account ?? ACCOUNT}
            {...(props.error ? { error: props.error } : {})}
          />
        </LayerHost>
      </MemoryRouter>
    </AnnouncerProvider>,
  );

const announced = () =>
  document.querySelector<HTMLElement>('.sr-only[aria-live="polite"]')?.textContent ?? "";
const rowText = (title: string) => {
  const label = screen.getByText(title, { selector: "span, p, div" });
  return (label.closest("li") ?? label.parentElement)?.textContent ?? "";
};

beforeAll(() => setViewportWidth(1024));

afterEach(() => {
  cleanup();
  setCoarsePointer(false);
  setViewportWidth(1024);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setProfileTimeZone(null);
});

describe("US-ACC-02 · US-QS-32 Profil as one page (issue 2014)", () => {
  it("US-ACC-02 shows the three facts as plain rows: Anzeigename, E-Mail and Zeitzone; no greeting card, no form", async () => {
    fakeServer();
    show();
    await screen.findByText("Anna");
    expect(rowText("Anzeigename")).toContain("Anna");
    expect(rowText("E-Mail")).toContain("anna@example.test");
    expect(rowText("Zeitzone")).toContain("Europe/​Berlin");
    expect(document.body.textContent).not.toContain("Hallo");
    expect(screen.queryByLabelText("Anzeigename")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    // Plain rows: nothing to press, so no chevron and no button among them.
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-QS-32 · F-0315 an unknown name and an unsaved zone read Name unbekannt and Zeitzone vom Gerät, never a bare unbekannt (Q08, Q23)", async () => {
    fakeServer({ ...PROFILE, displayName: null, timeZone: null });
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: "Europe/Berlin",
    } as Intl.ResolvedDateTimeFormatOptions);
    show();
    await screen.findByText("Name unbekannt");
    expect(rowText("Zeitzone")).toContain("Zeitzone vom Gerät");
    expect(document.body.textContent).not.toMatch(/(^|[^ ])unbekannt/);
  });

  it("US-QS-32 · F-0315 without a saved zone and without a device zone the row reads Zeitzone unbekannt (Q08)", async () => {
    fakeServer({ ...PROFILE, timeZone: null });
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: undefined,
    } as unknown as Intl.ResolvedDateTimeFormatOptions);
    show();
    await screen.findByText("Anna");
    expect(rowText("Zeitzone")).toContain("Zeitzone unbekannt");
  });

  it("US-ACC-02 · DS-52 while loading, a skeleton of the rows stands in with one status and hidden blocks", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    delayLoads();
    const { container } = show();
    expect((await screen.findByRole("status")).textContent).toContain("Profil wird geladen");
    expect(container.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(2);
    expect(screen.queryByText("Anzeigename")).toBeNull();
  });

  it("US-ACC-02 an unconfirmed e-mail address says what to do first (P-09)", async () => {
    fakeServer();
    show({ account: { ...ACCOUNT, emailConfirmed: false, mayShareWithFriends: false } });
    const notice = await screen.findByText(/E-Mail-Adresse bestätigen/);
    expect(notice.textContent).toContain("Teilen mit Freunden");
    expect(notice.getAttribute("role")).toBe("alert");
  });

  it("US-ACC-02 a confirmed e-mail address shows no warning", async () => {
    fakeServer();
    show();
    await screen.findByText("Anna");
    expect(document.body.textContent).not.toContain("bestätigen");
  });

  it("US-QS-32 · SG-COLOR-04 the error of the last sign-in step is drawn in the error tone, the unconfirmed e-mail stays amber (a deviation)", async () => {
    fakeServer();
    show({
      account: { ...ACCOUNT, emailConfirmed: false, mayShareWithFriends: false },
      error: "Die Anmeldung ist gerade nicht erreichbar.",
    });
    await screen.findByText("Anna");
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(2);
    const unconfirmed = alerts.find((a) => a.textContent?.includes("bestätigen"));
    const failed = alerts.find((a) => a.textContent?.includes("nicht erreichbar"));
    expect(unconfirmed?.className).toContain("bg-warning");
    expect(unconfirmed?.className).not.toContain("border-destructive");
    expect(failed?.className).toContain("border-destructive");
    expect(failed?.className).not.toContain("bg-warning");
  });
});

describe("US-ACC-02 profile page: the form in its layer (issue 2014)", () => {
  it("US-QS-32 · SG-SHEET-07 on a touch device the sheet opens with the focus on its title and no text selected", async () => {
    // The sheet edits stored values: a focused field would open the keyboard and select the name.
    setCoarsePointer(true);
    fakeServer();
    show({ sheet: true });
    const name = await screen.findByLabelText<HTMLInputElement>("Anzeigename");
    await waitFor(() => expect(document.activeElement?.tagName).toMatch(/^H[1-3]$/));
    expect(document.activeElement).not.toBe(name);
    expect(name.selectionStart).toBe(name.selectionEnd);
  });

  it("US-ACC-02 shows the saved profile and keeps Sichern inactive until something changes", async () => {
    fakeServer();
    show({ sheet: true });
    expect((await screen.findByLabelText<HTMLInputElement>("Anzeigename")).value).toBe("Anna");
    // Inactive, not disabled: a focused button that turns disabled loses the focus (US-QS-32, PF-045).
    const save = screen.getByRole("button", { name: "Sichern" });
    expect(save.hasAttribute("disabled")).toBe(false);
    expect(save.getAttribute("aria-disabled")).toBe("true");
  });

  it("US-ACC-02 saves a free display name with an Idempotency-Key, says so, closes the sheet and the page shows the new name (F-0086)", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    show({ sheet: true });
    const name = await screen.findByLabelText("Anzeigename");
    await user.clear(name);
    await user.type(name, "Anna Beispiel");
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(announced()).toBe("Einstellungen gesichert."));
    expect(puts).toHaveLength(1);
    expect(puts[0]?.key).toBeTruthy();
    expect(puts[0]?.body["displayName"]).toBe("Anna Beispiel");
    await waitFor(() => expect(screen.queryByLabelText("Anzeigename")).toBeNull());
    expect(screen.getByTestId("where").textContent).toBe("");
    expect(rowText("Anzeigename")).toContain("Anna Beispiel");
  });

  it("US-QS-32 · F-0085 a cleared display name is refused on the client: its message shows at the field and nothing is sent", async () => {
    const puts = fakeServer(PROFILE);
    const user = userEvent.setup();
    show({ sheet: true });
    const name = await screen.findByLabelText("Anzeigename");
    await user.clear(name);
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Gib einen Namen ein.");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(name.getAttribute("aria-describedby")).toContain(alert.id);
    expect(puts).toEqual([]);
  });

  it("US-ACC-02 prefills the time zone from the device when none is chosen and says so", async () => {
    fakeServer({ ...PROFILE, timeZone: null });
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: "Asia/Tokyo",
    } as Intl.ResolvedDateTimeFormatOptions);
    show({ sheet: true });
    expect((await screen.findByLabelText<HTMLInputElement>("Zeitzone")).value).toBe("Asia/Tokyo");
    expect(screen.getByText(/Vom Gerät übernommen/)).toBeTruthy();
  });

  it("US-QS-32 · SG-FORM-03 Zeitzone is the last field of the sheet and says done, Anzeigename before it says next", async () => {
    fakeServer();
    const user = userEvent.setup();
    show({ sheet: true });
    const zone = await screen.findByLabelText("Zeitzone");
    await user.click(screen.getByLabelText("Anzeigename"));
    expect(screen.getByLabelText("Anzeigename").getAttribute("enterkeyhint")).toBe("next");
    await user.click(zone);
    expect(zone.getAttribute("enterkeyhint")).toBe("done");
  });

  it("US-ACC-02 saving a time zone makes it the zone of all later dates (NFR-08)", async () => {
    fakeServer();
    const user = userEvent.setup();
    show({ sheet: true });
    const zone = await screen.findByLabelText("Zeitzone");
    await user.clear(zone);
    await user.type(zone, "America/New_York");
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(announced()).toBe("Einstellungen gesichert."));
    expect(currentTimeZone()).toBe("America/New_York");
  });

  it("US-ACC-02 an empty time zone is sent as none", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    show({ sheet: true });
    await user.clear(await screen.findByLabelText("Zeitzone"));
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]?.body["timeZone"]).toBeNull();
  });

  const refuse = (field?: string) =>
    response(400, {
      error: {
        code: "input.invalid",
        text: "RAW SERVER TEXT",
        ...(field ? { details: [{ field, code: "input.invalid" }] } : {}),
      },
    });

  it("US-ACC-02 a refused time zone stays visible with the German text, marks the field, keeps the input and keeps the sheet open", async () => {
    fakeServer(PROFILE, () => refuse("timeZone"));
    const user = userEvent.setup();
    show({ sheet: true });
    const zone = await screen.findByLabelText("Zeitzone");
    await user.clear(zone);
    await user.type(zone, "Mars/Olympus");
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Wähle eine Zeitzone aus der Liste.");
    expect(zone.getAttribute("aria-invalid")).toBe("true");
    expect(zone.getAttribute("aria-describedby")).toContain(alert.id);
    expect(document.activeElement).toBe(zone);
    expect(screen.getByLabelText("Anzeigename").getAttribute("aria-invalid")).not.toBe("true");
    expect((zone as HTMLInputElement).value).toBe("Mars/Olympus");
    expect(currentTimeZone()).not.toBe("Mars/Olympus");
    expect(screen.getByTestId("where").textContent).toBe("?sheet=profile");
    expect(document.body.textContent).not.toContain("RAW SERVER TEXT");
  });

  it("US-ACC-02 with two refused fields the first one in the form gets the focus", async () => {
    fakeServer(PROFILE, () =>
      response(400, {
        error: {
          code: "input.invalid",
          text: "x",
          details: [
            { field: "timeZone", code: "input.invalid" },
            { field: "displayName", code: "input.invalid" },
          ],
        },
      }),
    );
    const user = userEvent.setup();
    show({ sheet: true });
    const name = await screen.findByLabelText("Anzeigename");
    await user.type(name, "x");
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    await screen.findAllByRole("alert");
    expect(document.activeElement).toBe(name);
  });

  it("US-ACC-02 a refusal without a field moves the focus to the error text", async () => {
    fakeServer(PROFILE, () => refuse());
    const user = userEvent.setup();
    show({ sheet: true });
    await user.type(await screen.findByLabelText("Anzeigename"), "x");
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    expect(document.activeElement).toBe(await screen.findByRole("alert"));
  });

  it("US-ACC-02 · DS-49 a refusal shows the German text of its error code, never the raw server text", async () => {
    fakeServer(PROFILE, () => refuse("displayName"));
    const user = userEvent.setup();
    show({ sheet: true });
    await user.type(await screen.findByLabelText("Anzeigename"), "x");
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    await screen.findAllByRole("alert");
    expect(document.body.textContent).not.toContain("RAW SERVER TEXT");
    expect(document.body.textContent).toContain("Gib einen Namen ein, höchstens 80 Zeichen.");
  });

  it("US-ACC-02 · DS-48 editing a refused field takes its error away", async () => {
    fakeServer(PROFILE, () => refuse("displayName"));
    const user = userEvent.setup();
    show({ sheet: true });
    const name = await screen.findByLabelText("Anzeigename");
    await user.type(name, "x");
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    await screen.findAllByRole("alert");
    await user.type(name, "y");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-ACC-02 a token that vanishes before saving keeps the input and asks to sign in", async () => {
    fakeServer();
    const user = userEvent.setup();
    let available = true;
    render(
      <AnnouncerProvider>
        <MemoryRouter initialEntries={["/?sheet=profile"]}>
          <LayerHost>
            <ProfilePage
              api="http://api"
              token={async () => (available ? "tok" : undefined)}
              account={ACCOUNT}
            />
          </LayerHost>
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    const name = await screen.findByLabelText("Anzeigename");
    await user.type(name, "x");
    available = false;
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Melde dich an");
    expect((name as HTMLInputElement).value).toBe("Annax");
  });

  it("US-QS-32 on a phone the form is a sheet (a dialog) over the page", async () => {
    setViewportWidth(360);
    fakeServer();
    show({ sheet: true });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Anzeigename")).toBeTruthy();
  });
});
