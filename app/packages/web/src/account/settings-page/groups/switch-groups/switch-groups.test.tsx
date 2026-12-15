// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { refusalText } from "@/shared/lib/error-text";
import type { AccountProfile } from "../../../api/account-api";
import { useProfileSaver, type ProfileSaver } from "../profile-saver";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { MemoryRouter } from "react-router";
import { NotificationsGroup, PrivacyGroup } from "./switch-groups";

/** The privacy group holds a link row to a page, so it stands in a router like in the app. */
function Privacy(props: { saver: ProfileSaver }) {
  return (
    <MemoryRouter>
      <PrivacyGroup saver={props.saver} />
    </MemoryRouter>
  );
}

const PROFILE: AccountProfile = {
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
  } as AccountProfile["notifications"],
  replenishBuffer: 2,
  positionThresholds: null,
  rarityConsent: false,
  keyboardShortcuts: "plain",
  motion: "system",
};

const isOn = (toggle: HTMLElement) => toggle.getAttribute("aria-checked") === "true";

/** What the announcer says (its polite live region, `sr-only`). */
const announced = () =>
  document.querySelector<HTMLElement>('.sr-only[aria-live="polite"]')?.textContent ?? "";

function saverWith(save: ProfileSaver["save"], saved: Partial<AccountProfile> = {}): ProfileSaver {
  return { saved: { ...PROFILE, ...saved }, saving: false, save };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · F-0048 a switch is its own result", () => {
  it("US-QS-32 · F-0048 · F-0310 after a switch save no status box is in the DOM and the announcer says what changed for friends", async () => {
    const save = vi.fn<ProfileSaver["save"]>(async (next) => ({ ok: true, value: next }));
    const user = userEvent.setup();
    render(
      <AnnouncerProvider>
        <Privacy saver={saverWith(save)} />
      </AnnouncerProvider>,
    );
    await user.click(screen.getByRole("switch", { name: "Alles privat" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await vi.waitFor(() =>
      expect(announced()).toBe("Alles privat ist an. Freunde sehen nichts mehr von dir."),
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(save.mock.calls[0]?.[0]).toMatchObject({ everythingPrivate: true });
  });

  it("US-QS-32 · F-0048 a refused switch shows the German text of its code at its row (P-10)", async () => {
    const refusal = { code: "access.not_signed_in", text: "raw server text" };
    const save = vi.fn<ProfileSaver["save"]>(async () => ({ ok: false, error: refusal }));
    const user = userEvent.setup();
    render(
      <AnnouncerProvider>
        <Privacy saver={saverWith(save)} />
      </AnnouncerProvider>,
    );
    const toggle = screen.getByRole("switch", { name: "Alles privat" });
    await user.click(toggle);
    // The error stands at the row of the switch, is linked to it, and the switch keeps its old state (SG-FEED-02, P-10).
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(refusalText(refusal));
    expect(toggle.getAttribute("aria-describedby")).toContain(alert.id);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(toggle.closest("li")?.contains(alert)).toBe(true);
    expect(screen.queryByText("raw server text")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(announced()).toBe("");
  });
});

const TOKEN = async () => "tok";

/**
 * One rendering update of the browser. A control that becomes disabled while it has the focus loses the focus at the next
 * rendering update (jsdom runs that focus fixup on a 16 ms tick), so a focus check waits for one.
 */
const renderingUpdate = () => new Promise<void>((done) => setTimeout(done, 50));

/** The settings page's own saver, so `saving` flips the way it does in the app (US-QS-32). */
function LiveGroup(props: { group: "privacy" | "notifications" }) {
  const saver = useProfileSaver("http://api", TOKEN, PROFILE);
  return props.group === "privacy" ? (
    <Privacy saver={saver} />
  ) : (
    <NotificationsGroup saver={saver} />
  );
}

/**
 * A profile API that holds each PUT until the test lets it answer, so the save is still on its way while the test looks
 * at the focus. It answers with the profile it was sent.
 */
function heldProfileApi() {
  const puts: AccountProfile[] = [];
  const answers: (() => void)[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as AccountProfile;
      puts.push(body);
      await new Promise<void>((done) => answers.push(done));
      return new Response(JSON.stringify(body), { status: 200 });
    }),
  );
  return {
    puts,
    /** Waits until a PUT is on its way, then lets the oldest one answer. */
    answerNext: async () => {
      await vi.waitFor(() => expect(answers.length).toBeGreaterThan(0));
      answers.shift()?.();
    },
  };
}

/** Every switch of the two groups that save at once, with the stored value it writes. */
const ALL_PRIVATE_ON = "Alles privat ist an. Freunde sehen nichts mehr von dir.";
const ALL_PRIVATE_OFF = "Alles privat ist aus. Freunde sehen wieder, was du teilst.";

/** What the announcer says after the save of a switch: "Alles privat" says what friends see, the others "Gesichert." (F-0310). */
const saidAfter = (label: string, on: boolean) =>
  label === "Alles privat" ? (on ? ALL_PRIVATE_ON : ALL_PRIVATE_OFF) : "Gesichert.";

const SWITCHES: readonly {
  group: "privacy" | "notifications";
  label: string;
  value: (p: AccountProfile) => boolean;
}[] = [
  { group: "privacy", label: "Alles privat", value: (p) => p.everythingPrivate },
  // Worded positively (SG-CTRL-05): on shows recommendations, so the stored flag is its opposite.
  { group: "privacy", label: "Gerätevorschläge zeigen", value: (p) => !p.noRecommendations },
  {
    group: "privacy",
    label: "In die Seltenheit einrechnen",
    value: (p) => p.rarityConsent,
  },
  { group: "notifications", label: "Pflegephasen", value: (p) => p.notifications.phase },
];

describe("US-QS-32 · F-0048 a switch keeps its focus while it saves", () => {
  it.each(SWITCHES)(
    "US-QS-32 · F-0048 $group switch '$label' keeps the focus through its save and takes a second Space",
    async ({ group, label, value }) => {
      const api = heldProfileApi();
      const user = userEvent.setup();
      render(
        <AnnouncerProvider>
          <LiveGroup group={group} />
        </AnnouncerProvider>,
      );
      const box = screen.getByRole<HTMLButtonElement>("switch", { name: label });
      const before = isOn(box);

      box.focus();
      await user.keyboard(" ");
      await vi.waitFor(() => expect(api.puts).toHaveLength(1));
      await renderingUpdate();
      expect(api.puts.map(value)).toEqual([!before]);
      expect(document.activeElement).toBe(box);

      await api.answerNext();
      await vi.waitFor(() => expect(announced()).toBe(saidAfter(label, !before)));
      await renderingUpdate();
      expect(isOn(box)).toBe(!before);
      expect(document.activeElement).toBe(box);

      await user.keyboard(" ");
      await vi.waitFor(() => expect(api.puts).toHaveLength(2));
      expect(api.puts.map(value)).toEqual([!before, before]);
      await api.answerNext();
      await vi.waitFor(() => expect(isOn(box)).toBe(before));
      await renderingUpdate();
      expect(document.activeElement).toBe(box);
    },
  );

  it("US-QS-32 · F-0048 a switch pressed while another one saves sends nothing and keeps its state", async () => {
    const api = heldProfileApi();
    const user = userEvent.setup();
    render(
      <AnnouncerProvider>
        <LiveGroup group="privacy" />
      </AnnouncerProvider>,
    );
    const first = screen.getByRole<HTMLButtonElement>("switch", { name: "Alles privat" });
    const second = screen.getByRole<HTMLButtonElement>("switch", {
      name: "Gerätevorschläge zeigen",
    });

    first.focus();
    await user.keyboard(" ");
    await vi.waitFor(() => expect(api.puts).toHaveLength(1));

    second.focus();
    await user.keyboard(" ");
    expect(api.puts).toHaveLength(1);
    expect(isOn(second)).toBe(true);

    await api.answerNext();
    await vi.waitFor(() => expect(announced()).toBe(ALL_PRIVATE_ON));
    expect(isOn(first)).toBe(true);
    expect(isOn(second)).toBe(true);
  });
});

describe("US-QS-32 · SG-CTRL-02 the switches of the groups are switch rows (SG-CTRL-05)", () => {
  it("US-QS-32 · F-0310 · SG-CTRL-05 every privacy row is a switch with one line that names who sees what; no label is a negation except 'Alles privat'", () => {
    render(<Privacy saver={saverWith(vi.fn())} />);
    const rows = within(screen.getAllByRole("list")[0] as HTMLElement).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    for (const [label, help] of [
      ["Alles privat", "Freunde sehen nichts von dir. Deine Freigaben bleiben gespeichert."],
      ["Gerätevorschläge zeigen", "Nur für dich, aus deinem Bedarf."],
      ["In die Seltenheit einrechnen", "Andere sehen nur eine Zahl pro Art, nie deinen Namen."],
    ] as const) {
      const toggle = screen.getByRole("switch", { name: label });
      const described = toggle
        .getAttribute("aria-describedby")
        ?.split(" ")
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .join(" ");
      expect(described).toBe(help);
    }
    for (const row of screen.getAllByRole("switch")) {
      const name = row.getAttribute("aria-labelledby");
      const label = name ? document.getElementById(name)?.textContent : null;
      if (label !== "Alles privat") expect(label).not.toMatch(/^(Keine?|Nicht|Ohne)\b/);
    }
    // The shared line that said nothing about any row is gone (F-0310).
    expect(screen.queryByText("Du entscheidest, was geteilt und empfohlen wird.")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("US-QS-32 · F-0310 a row leads from the privacy settings to the page 'Was Freunde sehen'", () => {
    render(<Privacy saver={saverWith(vi.fn())} />);
    const link = screen.getByRole("link", { name: "Was Freunde sehen" });
    expect(link.getAttribute("href")).toBe("/friends/sharing");
  });

  it("US-QS-32 · F-0310 switching 'Alles privat' says what friends see from now on, switching it off says so too", async () => {
    const save = vi.fn<ProfileSaver["save"]>(async (next) => ({ ok: true, value: next }));
    const user = userEvent.setup();
    const { rerender } = render(
      <AnnouncerProvider>
        <Privacy saver={saverWith(save)} />
      </AnnouncerProvider>,
    );
    await user.click(screen.getByRole("switch", { name: "Alles privat" }));
    await vi.waitFor(() => expect(announced()).toBe(ALL_PRIVATE_ON));
    rerender(
      <AnnouncerProvider>
        <Privacy saver={saverWith(save, { everythingPrivate: true })} />
      </AnnouncerProvider>,
    );
    await user.click(screen.getByRole("switch", { name: "Alles privat" }));
    await vi.waitFor(() => expect(announced()).toBe(ALL_PRIVATE_OFF));
  });

  it("US-QS-32 · SG-CTRL-05 'Gerätevorschläge zeigen' is on when recommendations are not switched off and saves the opposite", async () => {
    const save = vi.fn<ProfileSaver["save"]>(async (next) => ({ ok: true, value: next }));
    const user = userEvent.setup();
    render(<Privacy saver={saverWith(save)} />);
    const toggle = screen.getByRole("switch", { name: "Gerätevorschläge zeigen" });
    expect(isOn(toggle)).toBe(true);
    await user.click(toggle);
    expect(save.mock.calls[0]?.[0]).toMatchObject({ noRecommendations: true });
  });

  it("US-QS-32 the notifications group has one switch row per occasion, each with one line, and no checkbox", () => {
    render(<NotificationsGroup saver={saverWith(vi.fn())} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    for (const name of ["Pflegephasen", "Behandlungen", "Messungen", "Gießen", "Geräte-Prüfung"]) {
      const toggle = screen.getByRole("switch", { name });
      expect(isOn(toggle)).toBe(true);
      expect(toggle.getAttribute("aria-describedby")).toBeTruthy();
    }
  });

  it("US-QS-30 · US-QS-32 offline the switches keep their state and the reason stands once below the group", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const save = vi.fn<ProfileSaver["save"]>(async (next) => ({ ok: true, value: next }));
    const user = userEvent.setup();
    render(<Privacy saver={saverWith(save)} />);
    await user.click(screen.getByRole("switch", { name: "Alles privat" }));
    expect(save).not.toHaveBeenCalled();
    expect(
      screen.getAllByText("Du bist offline. Das geht erst wieder mit Verbindung."),
    ).toHaveLength(1);
    expect(screen.getByRole("switch", { name: "Alles privat" }).getAttribute("aria-disabled")).toBe(
      "true",
    );
  });
});
