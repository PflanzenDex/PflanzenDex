// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import {
  accountPageOf,
  accountTopicAddress,
} from "@/shared/patterns/navigation/navigation/account-address";
import { accountAddress } from "@/shared/patterns/navigation/navigation/paths";
import { setProfileTimeZone } from "../../../shared/data";
import type { AccountProfile } from "../../api/account-api";
import { SettingsPage } from "../settings-page";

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
  },
  replenishBuffer: 2,
  positionThresholds: null,
  rarityConsent: false,
  keyboardShortcuts: "plain",
  motion: "system",
};

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

/**
 * A profile API that keeps what it is sent. `hold` says which answer waits until the test lets it through: the PUT (the
 * save is still on its way), or the read after it (the profile is not yet read again).
 */
function server(hold: "save" | "read-after-save") {
  let stored = PROFILE;
  const puts: AccountProfile[] = [];
  const answers: (() => void)[] = [];
  const held = () => new Promise<void>((done) => answers.push(done));
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/achievements/settings") return json({ calmMode: false });
      if (path === "/onboarding/style") return json({ style: "few", chosen: true });
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as AccountProfile;
        puts.push(body);
        if (hold === "save" && puts.length === 1) await held();
        stored = body;
        return json(body);
      }
      if (hold === "read-after-save" && puts.length > 0) await held();
      return json(stored);
    }),
  );
  return { puts, answer: () => answers.shift()?.() };
}

/** "Konto" as it moves between the list and a topic page: the profile stays in the cache, each page mounts anew. */
function Pages() {
  const topic = accountPageOf(useLocation().pathname)?.topic;
  return (
    <>
      <Link to={accountAddress("settings")}>zur Liste</Link>
      <Link to={accountTopicAddress("settings", "privacy")}>zum Datenschutz</Link>
      <SettingsPage api="http://api" token={async () => "tok"} topic={topic} />
    </>
  );
}
const show = (topic: "privacy" | "notifications") =>
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={[accountTopicAddress("settings", topic)]}>
        <Pages />
      </MemoryRouter>
    </AnnouncerProvider>,
  );

beforeAll(() => setViewportWidth(1024));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setProfileTimeZone(null);
});

describe("US-QS-17 a save and the next page of the settings", () => {
  it("US-ACC-02 · US-QS-17 a page opened while a save still runs waits for it, so its save keeps that change", async () => {
    const api = server("save");
    const user = userEvent.setup();
    show("privacy");
    await user.click(await screen.findByRole("switch", { name: "Alles privat" }));
    await waitFor(() => expect(api.puts).toHaveLength(1));
    await user.click(screen.getByRole("link", { name: "zur Liste" }));
    await user.click(await screen.findByRole("button", { name: /^Wunschliste/ }));
    const stepper = await screen.findByRole("group", { name: /Mindestzahl offener Wünsche/ });
    await user.click(within(stepper).getByRole("button", { name: "Mehr" }));
    const save = screen.getByRole("button", { name: /^Sicher/ });
    expect(save.getAttribute("aria-disabled")).toBe("true");
    await user.click(save);
    expect(api.puts).toHaveLength(1);
    api.answer();
    await waitFor(() => expect(save.getAttribute("aria-disabled")).not.toBe("true"));
    await user.click(save);
    await waitFor(() => expect(api.puts).toHaveLength(2));
    expect(api.puts[1]).toMatchObject({ everythingPrivate: true, replenishBuffer: 3 });
  });

  it("US-ACC-02 · US-QS-17 a page opened after a save starts from that change, also before the profile is read again", async () => {
    const api = server("read-after-save");
    const user = userEvent.setup();
    show("notifications");
    await user.click(await screen.findByRole("switch", { name: "Behandlungen" }));
    await waitFor(() => expect(api.puts).toHaveLength(1));
    await user.click(screen.getByRole("link", { name: "zur Liste" }));
    await user.click(screen.getByRole("link", { name: "zum Datenschutz" }));
    const hide = await screen.findByRole("switch", { name: "Alles privat" });
    await waitFor(() => expect(hide.getAttribute("aria-disabled")).not.toBe("true"));
    await user.click(hide);
    await waitFor(() => expect(api.puts).toHaveLength(2));
    expect(api.puts[1]?.notifications.treatment).toBe(false);
    expect(api.puts[1]?.everythingPrivate).toBe(true);
  });
});
