// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEWS_ENTRIES, unseenEntries } from "../whats-new";
import { lineKey } from "../news-keys";
import { WhatsNewPage } from "../whats-new-page/whats-new-page";
import { WhatsNewHint } from "./whats-new-hint";

const SEEN = "pflanzendex.news-seen-lines";
const ALL_KEYS = NEWS_ENTRIES.map((entry) => lineKey(entry.line));
/** Positions of the lines in display order, by what the dialog does with them (US-QS-27). */
const positions = (keep: (entry: (typeof NEWS_ENTRIES)[number]) => boolean) =>
  NEWS_ENTRIES.flatMap((entry, index) => (keep(entry) ? [index] : []));
const PLAIN_FEATURES = positions((entry) => entry.kind === "feature" && !entry.highlight);
const HIGHLIGHTS = positions((entry) => entry.highlight === true);
const FIXES = positions((entry) => entry.kind === "fix");
const token = async () => "tok";

/** The seen set with exactly the lines at `unseen` (positions in the list) not seen (US-DEV-06). */
function unseenAt(unseen: readonly number[]) {
  window.localStorage.setItem(
    SEEN,
    JSON.stringify(ALL_KEYS.filter((_key, index) => !unseen.includes(index))),
  );
}

/** The answer of the calm mode setting (US-ACH-08): one JSON answer for every request. */
const calmAnswer = (calmMode: boolean) =>
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ calmMode }), { status: 200 })),
  );

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.stubEnv("VITE_APP_VERSION", "1.2.3");
  calmAnswer(false);
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** "Heute" with the banner, the view's heading (the place the focus returns to) and the page "Neu" as a route. */
function renderHint() {
  return render(
    <MemoryRouter initialEntries={["/today"]}>
      <Routes>
        <Route
          path="/today"
          element={
            <main id="inhalt">
              <h1>Heute</h1>
              <WhatsNewHint api="http://api" token={token} />
            </main>
          }
        />
        <Route path="/account/news" element={<WhatsNewPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const bannerTitle = () => screen.queryByText("Neu in PflanzenDéx", { selector: "p" });
const summary = (count: number) =>
  screen.queryByText(`Version 1.2.3: ${count} ${count === 1 ? "Neuerung" : "Neuerungen"}`);
const linesAt = (indices: readonly number[]) => indices.map((index) => NEWS_ENTRIES[index]?.line);

/** Lets the calm mode request settle and the effects run (the banner decides after it). */
async function settle() {
  await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 20));
}

describe("US-QS-27 the banner on Heute after an update (US-DEV-06)", () => {
  it("US-QS-27 a first visit of a device shows nothing and records every line as seen", async () => {
    renderHint();
    await settle();
    expect(bannerTitle()).toBeNull();
    expect(unseenEntries()).toEqual([]);
  });

  it("US-QS-27 shows the banner Neu in PflanzenDéx once after an update, with the version and the count of the new lines", async () => {
    unseenAt([0, 1, 2]);
    renderHint();
    expect(await screen.findByText("Neu in PflanzenDéx", { selector: "p" })).toBeTruthy();
    expect(summary(3)).toBeTruthy();
  });

  it("US-ACC-04 US-QS-27 SG-SYS-02 while a deletion is requested the news wait: no banner, and the lines stay unseen", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (input) =>
        String(input).endsWith("/account/deletion")
          ? new Response(
              JSON.stringify({
                requested: true,
                requestedAt: "2026-11-14T08:00:00.000Z",
                dueAt: "2026-11-21T08:00:00.000Z",
              }),
              { status: 200 },
            )
          : new Response(JSON.stringify({ calmMode: false }), { status: 200 }),
      ),
    );
    unseenAt([0, 1, 2]);
    renderHint();
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(bannerTitle()).toBeNull();
    expect(unseenEntries()).toHaveLength(3);
  });

  it("US-QS-27 says one Neuerung in the singular", async () => {
    unseenAt([0]);
    renderHint();
    expect(await screen.findByText("Version 1.2.3: 1 Neuerung")).toBeTruthy();
  });

  it("US-QS-27 shows nothing when no line is unseen", async () => {
    unseenAt([]);
    renderHint();
    await settle();
    expect(bannerTitle()).toBeNull();
  });

  it("US-QS-27 the banner's trigger names the dialog it opens and says nothing about being expanded", async () => {
    unseenAt([0]);
    renderHint();
    const trigger = await screen.findByRole("button", { name: "Neuerungen ansehen" });
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger.hasAttribute("aria-expanded")).toBe(false);
  });

  it("US-QS-27 in the session in which it first shows, the banner shows again when Heute is opened again", async () => {
    unseenAt([0, 1, 2]);
    const first = renderHint();
    expect(await screen.findByText("Neu in PflanzenDéx", { selector: "p" })).toBeTruthy();
    first.unmount();
    renderHint();
    expect(await screen.findByText("Neu in PflanzenDéx", { selector: "p" })).toBeTruthy();
    expect(summary(3)).toBeTruthy();
  });

  it("US-QS-27 a visit that ends before the calm mode setting is known does not use the lines up", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined)),
    );
    unseenAt([0, 1, 2]);
    renderHint();
    expect(bannerTitle()).toBeNull();
    cleanup();
    expect(unseenEntries()).toHaveLength(3);
  });

  it("US-QS-27 the lines count as seen only when the banner ends, not when it first shows", async () => {
    unseenAt([0, 1, 2]);
    renderHint();
    expect(await screen.findByText("Neu in PflanzenDéx", { selector: "p" })).toBeTruthy();
    expect(unseenEntries()).toHaveLength(3);
  });

  /** The lines the dialog shows, as text, in order. */
  const dialogTexts = (dialog: HTMLElement) =>
    within(dialog)
      .queryAllByRole("listitem")
      .map((item) => item.querySelector("p")?.textContent);

  it("US-QS-27 Neuerungen ansehen opens the new features in a dialog with the link to the full page, and ends the banner at once", async () => {
    const [first, second] = PLAIN_FEATURES as [number, number];
    unseenAt([first, second]);
    renderHint();
    await userEvent.click(await screen.findByRole("button", { name: "Neuerungen ansehen" }));
    const dialog = await screen.findByRole("dialog", { name: "Neu in PflanzenDéx" });
    expect(dialogTexts(dialog)).toEqual(linesAt([first, second]));
    expect(within(dialog).getByRole("link", { name: "Alle Neuerungen" }).getAttribute("href")).toBe(
      "/account/news",
    );
    expect(bannerTitle()).toBeNull();
    expect(unseenEntries()).toEqual([]);
  });

  it("US-QS-27 the dialog shows the unseen features themselves, not the first lines of the list", async () => {
    const later = [PLAIN_FEATURES[8], PLAIN_FEATURES[9]] as [number, number];
    unseenAt(later);
    renderHint();
    await userEvent.click(await screen.findByRole("button", { name: "Neuerungen ansehen" }));
    const dialog = await screen.findByRole("dialog", { name: "Neu in PflanzenDéx" });
    expect(dialogTexts(dialog)).toEqual(linesAt(later));
    expect(dialogTexts(dialog)).not.toContain(NEWS_ENTRIES[0]?.line);
  });

  it("US-QS-27 the dialog shows no fix, and the banner still counts it", async () => {
    const feature = PLAIN_FEATURES[0] as number;
    const fixes = [FIXES[0], FIXES[1]] as [number, number];
    unseenAt([feature, ...fixes]);
    renderHint();
    expect(await screen.findByText("Version 1.2.3: 3 Neuerungen")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Neuerungen ansehen" }));
    const dialog = await screen.findByRole("dialog", { name: "Neu in PflanzenDéx" });
    expect(dialogTexts(dialog)).toEqual(linesAt([feature]));
    expect(unseenEntries()).toEqual([]);
  });

  it("US-QS-27 the dialog shows at most three lines, the marked feature first and the newest features after it", async () => {
    const marked = HIGHLIGHTS[0] as number;
    const plain = PLAIN_FEATURES.slice(0, 4);
    unseenAt([...plain, marked].sort((a, b) => a - b));
    renderHint();
    await userEvent.click(await screen.findByRole("button", { name: "Neuerungen ansehen" }));
    const dialog = await screen.findByRole("dialog", { name: "Neu in PflanzenDéx" });
    expect(dialogTexts(dialog)).toEqual(linesAt([marked, plain[0] as number, plain[1] as number]));
    expect(unseenEntries()).toEqual([]);
  });

  it("US-QS-27 the dialog has no heading of a version: the lines stand alone, newest first", async () => {
    unseenAt([PLAIN_FEATURES[0] as number, PLAIN_FEATURES[1] as number]);
    renderHint();
    await userEvent.click(await screen.findByRole("button", { name: "Neuerungen ansehen" }));
    const dialog = await screen.findByRole("dialog", { name: "Neu in PflanzenDéx" });
    expect(within(dialog).queryByText("Noch nicht veröffentlicht")).toBeNull();
    expect(within(dialog).queryAllByRole("heading", { level: 3 })).toEqual([]);
  });

  it("US-QS-27 a batch of fixes only gives one short sentence and the link, no list", async () => {
    unseenAt([FIXES[0] as number, FIXES[1] as number]);
    renderHint();
    await userEvent.click(await screen.findByRole("button", { name: "Neuerungen ansehen" }));
    const dialog = await screen.findByRole("dialog", { name: "Neu in PflanzenDéx" });
    expect(within(dialog).getByText("Diesmal gab es nur kleinere Verbesserungen.")).toBeTruthy();
    expect(within(dialog).queryAllByRole("listitem")).toEqual([]);
    expect(within(dialog).getByRole("link", { name: "Alle Neuerungen" }).getAttribute("href")).toBe(
      "/account/news",
    );
    expect(unseenEntries()).toEqual([]);
  });

  it("US-QS-27 closing the dialog returns the focus to the start of the view, as the banner is gone", async () => {
    unseenAt([0]);
    renderHint();
    await userEvent.click(await screen.findByRole("button", { name: "Neuerungen ansehen" }));
    await screen.findByRole("dialog", { name: "Neu in PflanzenDéx" });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Heute" })),
    );
  });

  it("US-QS-27 the link of the dialog leads to the page Neu in PflanzenDéx, which marks every line as seen", async () => {
    unseenAt([0]);
    renderHint();
    await userEvent.click(await screen.findByRole("button", { name: "Neuerungen ansehen" }));
    const dialog = await screen.findByRole("dialog", { name: "Neu in PflanzenDéx" });
    await userEvent.click(within(dialog).getByRole("link", { name: "Alle Neuerungen" }));
    expect(screen.getByText("Version 1.2.3")).toBeTruthy();
    expect(unseenEntries()).toEqual([]);
  });

  it("US-QS-27 Hinweis ausblenden ends the banner at once, and it does not return on a later visit or session", async () => {
    unseenAt([0, 1, 2]);
    renderHint();
    await userEvent.click(await screen.findByRole("button", { name: "Hinweis ausblenden" }));
    expect(bannerTitle()).toBeNull();
    cleanup();
    renderHint();
    await settle();
    expect(bannerTitle()).toBeNull();
    window.sessionStorage.clear();
    cleanup();
    renderHint();
    await settle();
    expect(bannerTitle()).toBeNull();
  });

  it("US-QS-27 a batch shown in an earlier session counts as seen and does not return, even when it was never closed", async () => {
    unseenAt([0, 1, 2]);
    const first = renderHint();
    expect(await screen.findByText("Neu in PflanzenDéx", { selector: "p" })).toBeTruthy();
    first.unmount();
    window.sessionStorage.clear(); // a later session
    renderHint();
    await settle();
    expect(bannerTitle()).toBeNull();
    expect(unseenEntries()).toEqual([]);
  });

  it("US-QS-27 a line that arrived after the shown batch shows in the next session", async () => {
    unseenAt([0, 1, 2]);
    const first = renderHint();
    expect(await screen.findByText("Neu in PflanzenDéx", { selector: "p" })).toBeTruthy();
    first.unmount();
    window.sessionStorage.clear();
    unseenAt([0, 1, 2, 7]);
    renderHint();
    expect(await screen.findByText("Version 1.2.3: 1 Neuerung")).toBeTruthy();
  });

  it("US-QS-27 in calm mode shows no banner and counts the lines as seen at once (US-ACH-08, US-ONB-07)", async () => {
    calmAnswer(true);
    unseenAt([0, 1, 2]);
    renderHint();
    await waitFor(() => expect(unseenEntries()).toEqual([]));
    expect(bannerTitle()).toBeNull();
  });

  it("US-QS-27 while the calm mode setting cannot be read, it shows nothing and counts nothing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => new Response("{}", { status: 500 })),
    );
    unseenAt([0, 1, 2]);
    renderHint();
    await settle();
    expect(bannerTitle()).toBeNull();
    expect(unseenEntries()).toHaveLength(3);
  });

  it("US-DEV-06 shows nothing and does not break when storage throws", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    renderHint();
    await settle();
    expect(bannerTitle()).toBeNull();
    expect(screen.getByText("Heute")).toBeTruthy();
  });
});
