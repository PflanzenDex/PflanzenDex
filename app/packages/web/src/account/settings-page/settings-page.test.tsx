// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setCoarsePointer, setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { setProfileTimeZone } from "../../shared/data";
import {
  ShortcutProvider,
  useShortcuts,
} from "@/shared/platform/device/keyboard/shortcut-provider/shortcut-provider";
import { SettingsPage } from "./settings-page";
import { PRIVACY_SWITCH_ADDRESS } from "../index";
import {
  ACCOUNT_TOPICS,
  accountPageOf,
  accountTopicAddress,
} from "@/shared/patterns/navigation/navigation/account-address";
import { accountAddress } from "@/shared/patterns/navigation/navigation/paths";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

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
      const path = new URL(String(url)).pathname;
      if (path === "/achievements/settings") return response(200, { calmMode: false });
      if (path === "/onboarding/style") return response(200, { style: "few", chosen: true });
      if (path !== "/account/profile") return response(404, {});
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
/** The settings as "Konto" shows them: the address names the topic that is a page of its own (US-QS-17). */
function Settings() {
  const topic = accountPageOf(useLocation().pathname)?.topic;
  return <SettingsPage api="http://api" token={token} topic={topic} />;
}
/** The address of a group: a topic has a page of its own, Wunschliste and Licht open a layer (`?sheet=<group>`). */
const at = (name?: string) => {
  const list = accountAddress("settings");
  if (name === undefined) return list;
  return ACCOUNT_TOPICS.settings.some((topic) => topic === name)
    ? accountTopicAddress("settings", name)
    : `${list}?sheet=${name}`;
};
// The app shell mounts the announcer above the page; a switch says its save through it (US-QS-32).
const show = (name?: string) =>
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={[at(name)]}>
        <Settings />
      </MemoryRouter>
    </AnnouncerProvider>,
  );
/** The row of a group in the list: a link when it leads to a page, a button when it opens a layer. */
const row = (title: string) =>
  waitFor(() => {
    const found = [...screen.queryAllByRole("button"), ...screen.queryAllByRole("link")].find((e) =>
      (e.textContent ?? "").startsWith(title),
    );
    if (!found) throw new Error(`no row "${title}"`);
    return found;
  });
/** What the announcer says (its polite live region, `sr-only`). */
const announced = () =>
  document.querySelector<HTMLElement>('.sr-only[aria-live="polite"]')?.textContent ?? "";
const isOn = (toggle: HTMLElement) => toggle.getAttribute("aria-checked") === "true";
/** The text of an element with the no-break space before a dot read as a space (the meta line, issue 2606). */
const flat = (el: HTMLElement) => (el.textContent ?? "").replace(/\u00a0/g, " ").trim();

beforeAll(() => setViewportWidth(1024));

afterEach(() => {
  cleanup();
  setCoarsePointer(false);
  setViewportWidth(1024);
  vi.unstubAllGlobals();
  setProfileTimeZone(null);
});

describe("US-ACC-02 settings page: notifications and global switches", () => {
  it("US-ACC-02 · US-QS-17 a switch saves at once and sends all seven occasions", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    show("notifications");
    await user.click(await screen.findByRole("switch", { name: "Behandlungen" }));
    await vi.waitFor(() => expect(announced()).toBe("Gesichert."));
    expect(puts).toHaveLength(1);
    expect(puts[0]?.body["notifications"]).toEqual({ ...PROFILE.notifications, treatment: false });
    await user.click(screen.getByRole("switch", { name: "Tausch" }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1]?.body["notifications"]).toEqual({
      ...PROFILE.notifications,
      treatment: false,
      swap: false,
    });
  });

  it("US-ACC-02 offers a switch for every occasion", async () => {
    fakeServer();
    show("notifications");
    for (const name of [
      "Pflegephasen",
      "Behandlungen",
      "Messungen",
      "Gießen",
      "Tausch",
      "Freunde",
      "Geräte-Prüfung",
    ])
      expect(await screen.findByRole("switch", { name })).toBeTruthy();
  });

  it("US-ACC-02 · US-QS-17 · SG-CTRL-05 'Alles privat' and 'Gerätevorschläge zeigen' save at once; switching the second off stores 'no recommendations'", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    show("privacy");
    await user.click(await screen.findByRole("switch", { name: "Alles privat" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    await user.click(screen.getByRole("switch", { name: "Gerätevorschläge zeigen" }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1]?.body).toMatchObject({ everythingPrivate: true, noRecommendations: true });
  });

  it("US-POK-14 the rarity consent is off by default and is saved when switched on", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    show("privacy");
    const box = await screen.findByRole("switch", {
      name: "In die Seltenheit einrechnen",
    });
    expect(isOn(box)).toBe(false);
    await user.click(box);
    await vi.waitFor(() => expect(announced()).toBe("Gesichert."));
    expect(puts[0]?.body).toMatchObject({ rarityConsent: true });
  });

  it("US-ACC-02 a default account shows 'Alles privat' off and 'Gerätevorschläge zeigen' on", async () => {
    fakeServer();
    show("privacy");
    expect(isOn(await screen.findByRole("switch", { name: "Alles privat" }))).toBe(false);
    expect(isOn(screen.getByRole("switch", { name: "Gerätevorschläge zeigen" }))).toBe(true);
  });

  it("US-QS-32 · SG-CTRL-02 the privacy layer is three switch rows with one line each and no checkbox or 'Mehr erfahren'", async () => {
    fakeServer();
    show("privacy");
    await screen.findByRole("switch", { name: "Alles privat" });
    expect(screen.getAllByRole("switch")).toHaveLength(3);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText("Mehr erfahren")).toBeNull();
  });

  it("US-QS-17 · P-10 a refused switch keeps its stored state and shows the German text of the error code", async () => {
    fakeServer(PROFILE, () =>
      response(400, {
        error: { code: "input.invalid", text: "RAW SERVER TEXT" },
      }),
    );
    const user = userEvent.setup();
    show("notifications");
    const box = await screen.findByRole("switch", { name: "Tausch" });
    await user.click(box);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Die Eingabe ist ungültig");
    // The error stands at the row of the switch (SG-FEED-02).
    expect(box.closest("li")?.contains(alert)).toBe(true);
    expect(document.body.textContent).not.toContain("RAW SERVER TEXT");
    expect(isOn(box)).toBe(true);
  });
});

describe("US-ACC-02 settings page: errors", () => {
  it("US-ACC-02 a load failure shows the text and 'Erneut versuchen'", async () => {
    fakeServer(500);
    show();
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("US-ACC-02 without a token nothing is sent and the user is asked to sign in", async () => {
    const puts = fakeServer();
    const calls = vi.mocked(fetch);
    render(
      <MemoryRouter>
        <SettingsPage api="http://api" token={async () => undefined} />
      </MemoryRouter>,
    );
    expect((await screen.findByRole("alert")).textContent).toContain("Melde dich neu an");
    expect(calls).not.toHaveBeenCalled();
    expect(puts).toHaveLength(0);
  });
});

describe("US-WUN-02 settings page: buffer of the wishlist warning", () => {
  const group = async () =>
    screen.findByRole("group", { name: "Mindestzahl offener Wünsche je Zone" });
  const value = (g: HTMLElement) => g.querySelector("output")?.textContent;

  it("US-WUN-02 · US-QS-32 shows the saved buffer as a stepper and says what it does and that 0 switches the warning off", async () => {
    fakeServer({ ...PROFILE, replenishBuffer: 4 });
    show("wishlist");
    expect(value(await group())).toBe("4");
    expect(screen.getByText(/0 schaltet die Warnung aus/)).toBeTruthy();
    // A whole number from 0 to 10 is no text field: nothing is typed and no phone keyboard opens (SG-CTRL-04).
    expect(screen.queryByRole("textbox", { name: /Mindestzahl/ })).toBeNull();
  });

  it("US-WUN-02 · US-QS-32 saves the number chosen with Mehr and Weniger with the profile", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    show("wishlist");
    const g = await group();
    await user.click(within(g).getByRole("button", { name: "Mehr" }));
    await user.click(within(g).getByRole("button", { name: "Mehr" }));
    await user.click(within(g).getByRole("button", { name: "Weniger" }));
    expect(value(g)).toBe("3");
    expect(puts).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(announced()).toBe("Einstellungen gesichert."));
    expect(puts[0]?.body["replenishBuffer"]).toBe(3);
  });

  it("US-WUN-02 · SG-CTRL-04 the stepper stops at 0 and at 10, so no wrong number can be sent", async () => {
    const puts = fakeServer({ ...PROFILE, replenishBuffer: 10 });
    const user = userEvent.setup();
    show("wishlist");
    const g = await group();
    await user.click(within(g).getByRole("button", { name: "Mehr" }));
    expect(value(g)).toBe("10");
    for (let i = 0; i < 12; i += 1)
      await user.click(within(g).getByRole("button", { name: "Weniger" }));
    expect(value(g)).toBe("0");
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]?.body["replenishBuffer"]).toBe(0);
  });

  it("US-WUN-02 a server refusal of the field shows the fix at the stepper and links it (P-10)", async () => {
    fakeServer(PROFILE, () =>
      response(400, {
        error: {
          code: "input.invalid",
          text: "x",
          details: [{ field: "replenishBuffer", code: "input.invalid" }],
        },
      }),
    );
    const user = userEvent.setup();
    show("wishlist");
    const g = await group();
    await user.click(within(g).getByRole("button", { name: "Mehr" }));
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.some((a) => a.textContent?.includes("ganze Zahl von 0 bis 10"))).toBe(true);
    expect(g.getAttribute("aria-describedby")).toBeTruthy();
  });
});

describe("US-LIC-03 settings page: thresholds of the position recommendation", () => {
  const LABELS = ["Direkt unter der Lampe ab", "Sehr nah ab", "Nah ab", "Mittlerer Abstand ab"];
  const fields = async () =>
    Promise.all(LABELS.map((label) => screen.findByLabelText<HTMLInputElement>(label)));
  const values = async () => (await fields()).map((input) => input.value);
  const field = (label: string) => screen.findByLabelText<HTMLInputElement>(label);

  it("US-LIC-03 shows four labelled lux fields with German grouping and the standard values as an assumption", async () => {
    fakeServer();
    show("light");
    expect(await values()).toEqual(["50.000", "15.000", "8.000", "4.000"]);
    expect(screen.getAllByText("Lux")).toHaveLength(4);
    expect(screen.getByText(/eine Annahme/)).toBeTruthy();
  });

  it("US-LIC-03 · Q-42 'Sichern' of Licht is inactive until a value changed, and an unchanged press sends nothing", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    show("light");
    await fields();
    const save = screen.getByRole("button", { name: "Sichern" });
    // Inactive, not disabled: a focused button that turns disabled loses the focus (PF-045); no "Keine Änderung" message.
    expect(save.hasAttribute("disabled")).toBe(false);
    expect(save.getAttribute("aria-disabled")).toBe("true");
    await user.click(save);
    expect(puts).toHaveLength(0);
    expect(announced()).not.toContain("Keine Änderung");
  });

  it("US-LIC-03 saves four whole values as numbers with the profile, typed with or without grouping", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    show("light");
    await fields();
    const second = await field("Sehr nah ab");
    await user.clear(second);
    await user.type(second, "16000");
    const fourth = await field("Mittlerer Abstand ab");
    await user.clear(fourth);
    await user.type(fourth, "3.000");
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(announced()).toBe("Einstellungen gesichert."));
    expect(puts[0]?.body["positionThresholds"]).toEqual([50000, 16000, 8000, 3000]);
    // The sheet closes after the save (F-0086); the row of the list carries the result, the stored values show on reopening.
    await waitFor(() => expect(screen.queryByLabelText("Sehr nah ab")).toBeNull());
    expect(
      (await screen.findByRole("button", { name: (name) => name.startsWith("Licht") })).textContent,
    ).toContain("eigene Schwellen");
    await user.click(screen.getByRole("button", { name: (name) => name.startsWith("Licht") }));
    expect(await values()).toEqual(["50.000", "16.000", "8.000", "3.000"]);
  });

  it("US-LIC-03 keeps the standard values unset when only another setting changes", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    show("privacy");
    await user.click(await screen.findByRole("switch", { name: "Alles privat" }));
    await vi.waitFor(() =>
      expect(announced()).toBe("Alles privat ist an. Freunde sehen nichts mehr von dir."),
    );
    expect(puts[0]?.body["positionThresholds"]).toBeNull();
  });

  it.each([
    ["Sehr nah ab", "60000", "Der Wert muss kleiner sein als der Wert darüber."],
    ["Mittlerer Abstand ab", "9000", "Der Wert muss kleiner sein als der Wert darüber."],
    ["Nah ab", "abc", "Gib eine ganze Zahl von 1 bis 200.000 Lux ein."],
    ["Direkt unter der Lampe ab", "250000", "Gib eine ganze Zahl von 1 bis 200.000 Lux ein."],
  ])(
    "US-LIC-03 refuses %j in '%s' before sending, names the field and answers the save",
    async (label, text, message) => {
      const puts = fakeServer();
      const user = userEvent.setup();
      show("light");
      const input = await field(label);
      await user.clear(input);
      await user.type(input, text);
      await user.click(screen.getByRole("button", { name: "Sichern" }));
      expect(await screen.findByText(message)).toBeTruthy();
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(screen.getByText("Prüfe die markierten Felder.")).toBeTruthy();
      expect(puts).toHaveLength(0);
    },
  );

  it("US-LIC-03 a refusal that names the thresholds marks all four fields", async () => {
    fakeServer(PROFILE, () =>
      response(400, {
        error: {
          code: "input.invalid",
          text: "x",
          details: [{ field: "positionThresholds", code: "input.invalid" }],
        },
      }),
    );
    const user = userEvent.setup();
    show("light");
    const first = await field("Direkt unter der Lampe ab");
    await user.clear(first);
    await user.type(first, "60000");
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(first.getAttribute("aria-invalid")).toBe("true"));
    for (const input of await fields()) expect(input.getAttribute("aria-invalid")).toBe("true");
  });
});

describe("US-ACH-08 calm mode on the settings page", () => {
  it("US-ACH-08 · US-QS-32 the settings list has the calm mode as its own switch row, off by default, outside every layer", async () => {
    fakeServer();
    show();
    const toggle = await screen.findByRole("switch", { name: "Ruhemodus" });
    expect(isOn(toggle)).toBe(false);
    expect(screen.queryByRole("heading", { name: "Wie nutzt du die App?" })).toBeNull();
  });

  it("US-ACH-08 · US-QS-32 the page 'Wie nutzt du die App?' keeps only the usage style", async () => {
    fakeServer();
    show("style");
    await screen.findByRole("combobox", { name: "Wie nutzt du die App?" });
    // The calm mode stands on the settings list, the shortcuts and the motion on the page "Bedienung", not on this one.
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText("Tastenkürzel")).toBeNull();
    expect(screen.queryByText("Bewegung")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("US-QS-15 · US-QS-32 the settings list has seven rows and does not scroll in a region of its own (DS-58)", () => {
  it("US-QS-15 · US-QS-32 four rows lead to a page, two open a layer and the calm mode is the one switch row, in the list between the style and the control; no list scrolls in a region of its own", async () => {
    fakeServer();
    show();
    const calm = await screen.findByRole("switch", { name: "Ruhemodus" });
    // The switch sits in the row's box, in the row's root (an `li`), in the group of "Wie nutzt du die App?" and "Bedienung".
    const group = calm.closest("li")?.parentElement;
    if (!group) throw new Error("the group is missing");
    expect(group.tagName).toBe("UL");
    expect(group.closest("[data-scroll-region]")).toBeNull();
    expect([...group.children].map((li) => (li.textContent ?? "").replace(/\u00a0/g, " "))).toEqual(
      [
        expect.stringMatching(/^Wie nutzt du die App\?/),
        expect.stringMatching(/^Ruhemodus/),
        expect.stringMatching(/^Bedienung/),
      ],
    );
    expect(document.querySelectorAll("button[aria-haspopup='dialog']")).toHaveLength(2);
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(
      ACCOUNT_TOPICS.settings.map((topic) => accountTopicAddress("settings", topic)),
    );
    // "Tastenkürzel" and "Bewegung" are on the page "Bedienung", not rows of the list.
    expect(screen.queryByRole("combobox", { name: "Tastenkürzel" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Bewegung" })).toBeNull();
  });

  it("US-QS-15 a hosted page may be lower than its content only from 1024 px, where a layer pane stands beside it (issue 2691)", async () => {
    fakeServer();
    render(
      <AnnouncerProvider>
        <MemoryRouter>
          <SettingsPage api="http://api" token={token} host />
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    await screen.findByRole("switch", { name: "Ruhemodus" });
    const classes = document.querySelector("[data-layer-host]")?.className.split(" ") ?? [];
    // Below 1024 px a `min-h-0` let the host collapse at 200 % text, and the card lay over the link below it.
    expect(classes).toContain("lg:min-h-0");
    expect(classes).not.toContain("min-h-0");
  });

  it("US-QS-32 the row 'Bedienung' says both choices in one line and leads to the page with them", async () => {
    fakeServer();
    const user = userEvent.setup();
    show();
    const control = await screen.findByRole("link", { name: /^Bedienung/ });
    expect(flat(control)).toContain("Einzeltasten · Bewegung wie Gerät");
    await user.click(control);
    expect(await screen.findByRole("combobox", { name: "Tastenkürzel" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Bewegung" })).toBeTruthy();
  });

  it("US-QS-32 the row 'Bedienung' shows the stored choices: Alt und Umschalt is 'Alt und Umschalt', Bewegung aus is 'aus'", async () => {
    fakeServer({ ...PROFILE, keyboardShortcuts: "modifier", motion: "reduced" });
    show();
    const control = await screen.findByRole("link", { name: /^Bedienung/ });
    expect(flat(control)).toContain("Alt und Umschalt · Bewegung aus");
  });
});

describe("US-QS-11 · Q16 the row and the page 'Bedienung' on a phone without a keyboard", () => {
  const touchPhone = () => {
    setCoarsePointer(true);
    setViewportWidth(360);
  };

  it("US-QS-11 · Q16 · F-0311 on a touch-only device the row says only 'Bewegung …' and the page has no 'Tastenkürzel' select", async () => {
    fakeServer();
    touchPhone();
    const user = userEvent.setup();
    show();
    const control = await screen.findByRole("link", { name: /^Bedienung/ });
    expect(flat(control)).toBe("Bedienung Bewegung wie Gerät");
    await user.click(control);
    expect(await screen.findByRole("combobox", { name: "Bewegung" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Tastenkürzel" })).toBeNull();
    expect(screen.queryByText("Tastenkürzel")).toBeNull();
  });

  it("US-QS-11 · Q16 a device with a mouse keeps the 'Tastenkürzel' select, whatever the screen width", async () => {
    fakeServer();
    setViewportWidth(360);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("link", { name: /^Bedienung/ }));
    expect(await screen.findByRole("combobox", { name: "Tastenkürzel" })).toBeTruthy();
  });
});

describe("US-QS-32 · SG-SHAPE-07 the settings are three flat groups, 24 px apart, without a card around them", () => {
  it("US-QS-32 the groups are the lists of notifications and privacy, of the style, the calm mode and the control, and of the wishlist and the light", async () => {
    fakeServer();
    show();
    await screen.findByRole("switch", { name: "Ruhemodus" });
    const lists = screen.getAllByRole("list");
    expect(lists).toHaveLength(3);
    expect(lists.map((l) => within(l).getAllByRole("listitem").length)).toEqual([2, 3, 2]);
    // No card and no shadow around the groups: the page is the background of the groups (SG-SHAPE-07).
    const column = lists[0]?.closest("section")?.parentElement;
    expect(column?.className).toContain("gap-6");
    expect(column?.closest("[class*='shadow']")).toBeNull();
    expect(column?.className).not.toMatch(/\bshadow|rounded-card|bg-card/);
  });

  it("US-QS-32 · issue 2231 on its own the page names itself in a heading; as a section of Konto the bar names it and the page has no heading of its own", async () => {
    fakeServer();
    show();
    expect(await screen.findByRole("heading", { level: 1, name: "Einstellungen" })).toBeTruthy();
    cleanup();
    render(
      <AnnouncerProvider>
        <MemoryRouter>
          <SettingsPage api="http://api" token={token} host />
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    await screen.findByRole("switch", { name: "Ruhemodus" });
    expect(screen.queryByRole("heading", { name: "Einstellungen" })).toBeNull();
  });

  it("US-QS-32 a last group of the host follows the three groups (the way to the locations)", async () => {
    fakeServer();
    render(
      <AnnouncerProvider>
        <MemoryRouter>
          <SettingsPage api="http://api" token={token} host after={<p>Weiter</p>} />
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    await screen.findByRole("switch", { name: "Ruhemodus" });
    expect(screen.getByText("Weiter").previousElementSibling?.querySelector("ul")).not.toBeNull();
  });
});

describe("US-ONB-03 keeper style on the profile page", () => {
  it("US-ONB-03 the profile offers 'Wie nutzt du die App?' with the stored style", async () => {
    fakeServer();
    show("style");
    const select = await screen.findByRole<HTMLSelectElement>("combobox", {
      name: "Wie nutzt du die App?",
    });
    expect(select.value).toBe("few");
  });
});

function Where() {
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="where">{useLocation().search}</output>
      <button onClick={() => void navigate(-1)}>Browser zurück</button>
    </>
  );
}
const showWithBack = () =>
  render(
    <MemoryRouter>
      <Where />
      <SettingsPage api="http://api" token={token} />
    </MemoryRouter>,
  );

/** A page with the link to the switch, and the settings at their addresses, as the app routes them. */
function LinkAndSettings() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return (
    <>
      <output data-testid="address">{pathname + search}</output>
      <button onClick={() => void navigate(-1)}>Browser zurück</button>
      <Routes>
        <Route path="/elsewhere" element={<Link to={PRIVACY_SWITCH_ADDRESS}>Alles privat</Link>} />
        <Route path="/account/settings/:topic" element={<Settings />} />
      </Routes>
    </>
  );
}

describe("US-SOZ-04 the link to the switch 'Alles privat' (F-0373, issue 2960)", () => {
  it("US-SOZ-04 · US-QS-17 the address is the page of 'Datenschutz und Empfehlungen'", () => {
    expect(PRIVACY_SWITCH_ADDRESS).toBe(accountTopicAddress("settings", "privacy"));
  });

  it("US-SOZ-04 · US-QS-17 leads to the page that holds the switch, and Back returns to the page before", async () => {
    fakeServer();
    const user = userEvent.setup();
    render(
      <AnnouncerProvider>
        <MemoryRouter initialEntries={["/elsewhere"]}>
          <LinkAndSettings />
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    const address = () => screen.getByTestId("address").textContent;
    await user.click(screen.getByRole("link", { name: "Alles privat" }));
    expect(await screen.findByRole("switch", { name: "Alles privat" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(address()).toBe("/account/settings/privacy");
    await user.click(screen.getByText("Browser zurück"));
    await waitFor(() => expect(address()).toBe("/elsewhere"));
  });
});

describe("US-QS-17 settings as a list of groups", () => {
  it("US-QS-17 lists the six groups, each with its current value (the profile is a page of its own)", async () => {
    fakeServer();
    show();
    expect((await row("Benachrichtigungen")).textContent).toContain("noch nicht eingerichtet");
    expect((await row("Datenschutz und Empfehlungen")).textContent).toContain("Standard");
    expect((await row("Wie nutzt du die App?")).textContent).toContain("ein paar Pflanzen");
    expect(flat(await row("Bedienung"))).toContain("Einzeltasten · Bewegung wie Gerät");
    expect((await row("Wunschliste")).textContent).toContain("mind. 2 je Zone");
    expect((await row("Licht")).textContent).toContain("Standard-Schwellen");
    expect(screen.queryByLabelText("Anzeigename")).toBeNull();
  });

  it("US-QS-17 summarises what is on in the privacy group and own light thresholds", async () => {
    fakeServer({
      ...PROFILE,
      everythingPrivate: true,
      rarityConsent: true,
      positionThresholds: [60000, 20000, 9000, 3000],
      notifications: { ...PROFILE.notifications, swap: false },
    });
    show();
    expect(flat(await row("Datenschutz und Empfehlungen"))).toContain(
      "alles privat · Seltenheit zählt mit",
    );
    expect((await row("Licht")).textContent).toContain("eigene Schwellen");
    expect((await row("Benachrichtigungen")).textContent).toContain("noch nicht eingerichtet");
  });

  it("US-QS-32 the row Benachrichtigungen says noch nicht eingerichtet and counts no switch, also with every switch off", async () => {
    fakeServer({
      ...PROFILE,
      notifications: {
        phase: false,
        treatment: false,
        measurement: false,
        watering: false,
        swap: false,
        friends: false,
        equipment: false,
      },
    });
    show();
    const text = (await row("Benachrichtigungen")).textContent ?? "";
    expect(text).toContain("noch nicht eingerichtet");
    expect(text).not.toMatch(/von \d+ an/);
  });

  it("US-QS-32 · P-08 · issue 2800 a failing style load shows no value and no retry under its row; the page behind the row shows the failure with 'Erneut versuchen'", async () => {
    fakeServer();
    const ok = globalThis.fetch;
    let failing = true;
    let asked = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        const failed = new URL(String(url)).pathname === "/onboarding/style" && failing;
        if (failed) asked += 1;
        return failed ? response(500, {}) : ok(url, init);
      }),
    );
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[at()]}>
        <Where />
        <Settings />
      </MemoryRouter>,
    );
    const styleRow = await screen.findByRole("link", { name: /^Wie nutzt/ });
    await vi.waitFor(() => expect(asked).toBeGreaterThan(0));
    // The row carries its title and nothing else: no dash, no "Nicht geladen", no "unbekannt", no retry (q-215).
    await vi.waitFor(() => expect(flat(styleRow)).toBe("Wie nutzt du die App?"));
    expect(screen.queryByText(/Nicht geladen|unbekannt|–/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Erneut versuchen/ })).toBeNull();
    await user.click(styleRow);
    const retry = await screen.findByRole("button", { name: /Erneut versuchen/ });
    // The failure is on the page behind the row, with its own text.
    expect(screen.getByRole("heading", { name: /nicht erreichbar/ })).toBeTruthy();
    failing = false;
    await user.click(retry);
    expect(await screen.findByRole("combobox", { name: "Wie nutzt du die App?" })).toBeTruthy();
    await user.click(screen.getByText("Browser zurück"));
    await waitFor(async () => expect(flat(await row("Wie nutzt"))).toContain("ein paar Pflanzen"));
  });

  it.each([
    ["notifications", /Gießen/],
    ["privacy", /Alles privat/],
    ["style", /Wie nutzt du die App\?/],
    ["control", /Tastenkürzel/],
  ])(
    "US-QS-17 the page /account/settings/%s shows its content, with no layer",
    async (name, content) => {
      fakeServer();
      show(name);
      expect(await screen.findByLabelText(content)).toBeTruthy();
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );

  it.each([
    ["wishlist", "Wunschliste", /Mindestzahl offener Wünsche/],
    ["light", "Licht", /Direkt unter der Lampe ab/],
  ])("US-QS-17 the address ?sheet=%s opens the layer %s", async (sheet, title, content) => {
    fakeServer();
    show(sheet);
    expect(await screen.findByLabelText(content)).toBeTruthy();
    expect(screen.getByRole("heading", { name: title })).toBeTruthy();
  });

  it("US-QS-17 a row opens its layer, Back closes it and the list stays", async () => {
    fakeServer();
    const user = userEvent.setup();
    showWithBack();
    await user.click(await row("Wunschliste"));
    expect(screen.getByTestId("where").textContent).toBe("?sheet=wishlist");
    expect(await screen.findByRole("group", { name: /Mindestzahl offener Wünsche/ })).toBeTruthy();
    // The layer is a modal dialog from 1024 px too: the control of the test frame behind it takes no pointer.
    fireEvent.click(screen.getByText("Browser zurück"));
    await waitFor(() => expect(screen.queryByRole("group", { name: /Mindestzahl/ })).toBeNull());
    expect(screen.getByTestId("where").textContent).toBe("");
    expect(await row("Wunschliste")).toBeTruthy();
  });

  it("US-QS-17 on a phone the layer is a sheet and a closed layer holds no form", async () => {
    setViewportWidth(360);
    fakeServer();
    const user = userEvent.setup();
    show();
    await user.click(await row("Licht"));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByLabelText("Direkt unter der Lampe ab")).toBeTruthy();
    setViewportWidth(1024);
  });

  it("US-QS-17 Wunschliste and Licht save only their own field with the rest of the stored profile", async () => {
    const puts = fakeServer({ ...PROFILE, displayName: null });
    const user = userEvent.setup();
    show("wishlist");
    const stepper = await screen.findByRole("group", { name: /Mindestzahl offener Wünsche/ });
    await user.click(within(stepper).getByRole("button", { name: "Mehr" }));
    await user.click(within(stepper).getByRole("button", { name: "Mehr" }));
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]?.body).toMatchObject({
      replenishBuffer: 4,
      displayName: null,
      timeZone: "Europe/Berlin",
      positionThresholds: null,
    });
  });

  it("US-QS-17 · P-10 a refused save of a group shows the German text of its error code", async () => {
    fakeServer(PROFILE, () =>
      response(400, { error: { code: "input.invalid", text: "RAW SERVER TEXT" } }),
    );
    const user = userEvent.setup();
    show("light");
    const input = await screen.findByLabelText("Sehr nah ab");
    await user.clear(input);
    await user.type(input, "16000");
    await user.click(screen.getByRole("button", { name: "Sichern" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Die Eingabe ist ungültig");
    expect(document.body.textContent).not.toContain("RAW SERVER TEXT");
  });
});

/** Shows the mode the shortcut provider holds, so a test sees the change take effect at once (US-QS-11). */
function ModeOut() {
  return <output data-testid="mode">{useShortcuts().mode ?? "unbekannt"}</output>;
}

describe("US-QS-11 settings: keyboard shortcuts", () => {
  const targets = {
    search: "/discover?view=catalog",
    today: "/today",
    collection: "/collection",
    species: "/collection?view=species",
    wishlist: "/collection?view=wishlist",
  };
  const showWithProvider = () =>
    render(
      <MemoryRouter initialEntries={[at("control")]}>
        <ShortcutProvider mode="plain" targets={targets}>
          <ModeOut />
          <Settings />
        </ShortcutProvider>
      </MemoryRouter>,
    );

  it("US-QS-11 the choice 'Alt und Umschalt' saves at once with the profile and takes effect at once", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    showWithProvider();
    await user.selectOptions(
      await screen.findByRole("combobox", { name: "Tastenkürzel" }),
      "Alt und Umschalt",
    );
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]?.body["keyboardShortcuts"]).toBe("modifier");
    expect(puts[0]?.body["notifications"]).toEqual(PROFILE.notifications);
    expect(screen.getByTestId("mode").textContent).toBe("modifier");
    await waitFor(() =>
      expect(
        (screen.getByRole("combobox", { name: "Tastenkürzel" }) as HTMLSelectElement).value,
      ).toBe("modifier"),
    );
  });

  it("US-QS-11 the choice 'Aus' turns every shortcut off; choosing the stored one again sends nothing", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    showWithProvider();
    const field = await screen.findByRole("combobox", { name: "Tastenkürzel" });
    await user.selectOptions(field, "Aus");
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]?.body["keyboardShortcuts"]).toBe("disabled");
    expect(screen.getByTestId("mode").textContent).toBe("disabled");
    await waitFor(() => expect((field as HTMLSelectElement).value).toBe("disabled"));
    await user.selectOptions(field, "Aus");
    expect(puts).toHaveLength(1);
  });

  it("US-QS-11 · P-10 a refused choice keeps the stored mode and shows the German text of the error code", async () => {
    const puts = fakeServer(PROFILE, () =>
      response(400, {
        error: {
          code: "input.invalid",
          text: "Die Eingabe ist ungültig. Prüfe die markierten Felder.",
          details: [{ field: "keyboardShortcuts", code: "input.invalid" }],
        },
      }),
    );
    const user = userEvent.setup();
    showWithProvider();
    await user.selectOptions(await screen.findByRole("combobox", { name: "Tastenkürzel" }), "Aus");
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByTestId("mode").textContent).toBe("plain");
  });
});

describe("US-QS-33 settings: motion", () => {
  const root = document.documentElement;
  afterEach(() => {
    delete root.dataset.motion;
    window.localStorage.clear();
  });
  const showStyle = () =>
    render(
      <MemoryRouter initialEntries={[at("control")]}>
        <Settings />
      </MemoryRouter>,
    );

  it("US-QS-33 · US-QS-32 the page 'Bedienung' offers 'Bewegung' with 'Wie auf dem Gerät' (default) and 'Bewegung aus' and one line of help", async () => {
    fakeServer();
    showStyle();
    const field = (await screen.findByRole("combobox", { name: "Bewegung" })) as HTMLSelectElement;
    expect([...field.options].map((o) => o.text)).toEqual(["Wie auf dem Gerät", "Bewegung aus"]);
    expect(field.value).toBe("system");
    expect(
      screen.getByText(
        "Aus: Ansichten, Karten und Ebenen wechseln ohne Animation. Alles bleibt erreichbar.",
      ),
    ).toBeTruthy();
  });

  it("US-QS-33 'Bewegung aus' saves with the profile and applies at once on the open screen, without a reload", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    showStyle();
    const field = await screen.findByRole("combobox", { name: "Bewegung" });
    await user.selectOptions(field, "Bewegung aus");
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]?.body["motion"]).toBe("reduced");
    expect(puts[0]?.body["keyboardShortcuts"]).toBe("plain");
    await waitFor(() => expect(root.dataset.motion).toBe("reduced"));
    await user.selectOptions(field, "Wie auf dem Gerät");
    await waitFor(() => expect(puts).toHaveLength(2));
    await waitFor(() => expect(root.dataset.motion).toBeUndefined());
  });

  it("US-QS-33 · P-10 a refused save keeps the old value and shows the German text of the error code", async () => {
    const puts = fakeServer(PROFILE, () =>
      response(400, {
        error: {
          code: "input.invalid",
          text: "Die Eingabe ist ungültig. Prüfe die markierten Felder.",
          details: [{ field: "motion", code: "input.invalid" }],
        },
      }),
    );
    const user = userEvent.setup();
    showStyle();
    const field = (await screen.findByRole("combobox", { name: "Bewegung" })) as HTMLSelectElement;
    await user.selectOptions(field, "Bewegung aus");
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(root.dataset.motion).toBeUndefined();
    await waitFor(() => expect(field.value).toBe("system"));
  });
});

describe("US-QS-32 settings: one line of hint, the rest behind Mehr erfahren (SG-COPY-05)", () => {
  it("US-QS-32 the Wunschliste warning says its one line; the zones and the default sit behind Mehr erfahren", async () => {
    fakeServer();
    show("wishlist");
    await screen.findByRole("group", { name: /Mindestzahl offener Wünsche/ });
    const line = screen.getByText("Warnt bei zu wenigen offenen Wünschen.");
    expect(line.closest("details")).toBeNull();
    const more = line.closest("div")?.querySelector("details");
    expect(more?.textContent).toContain("Gilt je Zone 2 bis 4.");
    expect(more?.textContent).not.toContain("Warnt bei zu wenigen offenen Wünschen.");
  });

  it("US-QS-32 the notification group says in one line that reminders need a setup", async () => {
    fakeServer();
    show("notifications");
    await screen.findByRole("switch", { name: "Tausch" });
    expect(screen.getByText("Erinnerungen nur, wenn eingerichtet.")).toBeTruthy();
    expect(document.body.textContent).not.toContain("werden erst verschickt");
  });
});

describe("US-QS-12 · SG-SHAPE-02 settings page: the rows in forced colors", () => {
  it("US-QS-12 · issue 2692 the groups keep their edge in forced colors, and no row reaches out of its group", async () => {
    fakeServer();
    show();
    const first = await screen.findByRole("link", { name: /^Benachrichtigungen/ });
    const group = first.closest("ul");
    expect(group?.className).toContain("forced-colors:border-[CanvasText]");
    expect(first.closest("li")?.className).not.toContain("-mx-");
  });
});
