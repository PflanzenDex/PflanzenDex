// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../../shared/data";
import { QueryClientProvider } from "@tanstack/react-query";
import { RemindersSection } from "../../reminders-section/reminders-section";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import { hasOwnBorder, isTinted } from "@/shared/ui/button.roles";
import { hasErrorMark } from "@/shared/testing/refusal-mark";
import table from "../../monitoring.de.json";
import { SettingsFormSkeleton } from "./settings-form.skeleton";

beforeAll(() => {
  // jsdom has no matchMedia; a wide screen shows the layers as panes (US-QS-15), so the footers are in the page.
  // A fine pointer keeps the typed date field (US-QS-32): only the width answers true.
  window.matchMedia = ((query: string) => ({
    matches: !/pointer:\s*coarse/.test(query),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
});

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const SAVED = {
  sendTime: "08:00",
  quietFrom: null,
  quietTo: null,
  paused: {},
  measurementDays: 30,
};

function fakeServer(saved: unknown = SAVED) {
  const puts: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      if (new URL(String(url)).pathname !== "/reminders/settings") return response(404, {});
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        puts.push(body);
        return response(200, body);
      }
      return response(200, saved);
    }),
  );
  return puts;
}

/** The section with one layer open by its address (`?sheet=`), as a link or a Back would open it, in the account frame (US-QS-15). */
const show = (at: string) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[at]}>
        <AnnouncerProvider>
          <LayerHost>
            <RemindersSection api="http://api" token={token} />
          </LayerHost>
        </AnnouncerProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
/** What the app's live region says (SG-FEED-04): a closed sheet has no notice of its own. */
const said = () => document.querySelector("[aria-live='polite']")?.textContent ?? "";

describe("US-MON-08 reminder settings in layers", () => {
  it("US-MON-08 shows the saved time, quiet hours and days in the layer Wann erinnern?", async () => {
    fakeServer({ ...SAVED, sendTime: "07:30", quietFrom: "22:00", quietTo: "06:00" });
    show("/?sheet=times");
    expect(
      (await screen.findByLabelText<HTMLInputElement>("Uhrzeit der täglichen Prüfung")).value,
    ).toBe("07:30");
    expect(screen.getByLabelText<HTMLInputElement>("Von (optional)").value).toBe("22:00");
    expect(screen.getByLabelText<HTMLInputElement>("Bis (optional)").value).toBe("06:00");
    const days = screen.getByLabelText<HTMLInputElement>("Messung überfällig nach");
    expect(days.value).toBe("30");
    // SG-FORM-01: the unit stands as a suffix inside the field, not in the label.
    expect(days.parentElement?.textContent).toBe("Tage");
  });

  it("US-MON-08 saves time, quiet hours and days as a whole, keeps the pauses and confirms it", async () => {
    const puts = fakeServer({ ...SAVED, paused: { swap: "2026-11-02" } });
    const user = userEvent.setup();
    show("/?sheet=times");
    const time = await screen.findByLabelText("Uhrzeit der täglichen Prüfung");
    await user.clear(time);
    await user.type(time, "07:15");
    await user.type(screen.getByLabelText("Von (optional)"), "22:00");
    await user.type(screen.getByLabelText("Bis (optional)"), "06:00");
    await user.click(screen.getByRole("button", { name: "Erinnerungen sichern" }));
    await waitFor(() => expect(said()).toBe("Erinnerungen gesichert."));
    expect(puts).toEqual([
      {
        sendTime: "07:15",
        quietFrom: "22:00",
        quietTo: "06:00",
        paused: { swap: "2026-11-02" },
        measurementDays: 30,
      },
    ]);
  });

  it("US-MON-08 ends a pause on its page without touching the other occasions", async () => {
    const puts = fakeServer({ ...SAVED, paused: { watering: "2026-11-01", swap: "2026-11-02" } });
    const user = userEvent.setup();
    show("/?sheet=pauses&lfrom=2");
    await screen.findByLabelText("Gießen pausiert bis");
    await user.click(screen.getByRole("button", { name: "Gießen: Pause beenden" }));
    await user.click(screen.getByRole("button", { name: "Pausen sichern" }));
    await waitFor(() => expect(said()).toBe("Pausen gesichert."));
    expect(puts[0]?.["paused"]).toEqual({ swap: "2026-11-02" });
  });

  it("US-MON-08 'Eine Woche' sets the pause to seven days from today", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-10T12:00:00Z"));
    try {
      fakeServer();
      const user = userEvent.setup({ advanceTimers: () => undefined });
      show("/?sheet=pauses&lfrom=2");
      await screen.findByLabelText("Gießen pausiert bis");
      await user.click(screen.getByRole("button", { name: "Gießen: eine Woche pausieren" }));
      expect(screen.getByLabelText<HTMLInputElement>("Gießen pausiert bis").value).toBe(
        "17.10.2026",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("US-QS-32 · SG-BTN-01 'Eine Woche' is a tinted button without a border (FX-39 sweep 3)", async () => {
    fakeServer();
    show("/?sheet=pauses&lfrom=2");
    await screen.findByLabelText("Gießen pausiert bis");
    const week = screen.getByRole("button", { name: "Gießen: eine Woche pausieren" });
    expect(isTinted(week)).toBe(true);
    expect(hasOwnBorder(week)).toBe(false);
  });

  it("US-MON-08 refuses one quiet hour without the other and sends nothing", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    show("/?sheet=times");
    await user.type(await screen.findByLabelText("Von (optional)"), "22:00");
    await user.click(screen.getByRole("button", { name: "Erinnerungen sichern" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Beginn und Ende");
    expect(puts).toHaveLength(0);
  });

  it("US-MON-08 refuses days outside 1 to 365 and shows the server refusal when it comes", async () => {
    const puts = fakeServer();
    const user = userEvent.setup();
    show("/?sheet=times");
    const days = await screen.findByLabelText("Messung überfällig nach");
    await user.clear(days);
    await user.type(days, "0");
    await user.click(screen.getByRole("button", { name: "Erinnerungen sichern" }));
    expect((await screen.findByRole("alert")).textContent).toContain("1 bis 365");
    expect(puts).toHaveLength(0);
  });

  it("US-QS-17 a closed layer loads no settings: the rows alone show without a request", async () => {
    fakeServer();
    show("/");
    expect(await screen.findByRole("button", { name: /^Wann erinnern\?/ })).toBeTruthy();
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Uhrzeit der täglichen Prüfung")).toBeNull();
  });
});

describe("US-QS-14 issue 1697 · the reminder form show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(
      <SettingsFormSkeleton label={table["times.loading"]} />,
      table["times.loading"],
    ));
});

describe("US-QS-32 · SG-FORM-05 a complaint about the times stands at its field", () => {
  const send = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole("button", { name: "Erinnerungen sichern" }));
  const markedBy = (field: HTMLElement, line: HTMLElement) =>
    field.getAttribute("aria-invalid") === "true" &&
    (field.getAttribute("aria-describedby")?.split(" ") ?? []).includes(line.id);

  it("US-QS-32 · SG-FORM-05 one quiet hour without the other stands at both quiet fields", async () => {
    fakeServer();
    const user = userEvent.setup();
    show("/?sheet=times");
    const from = await screen.findByLabelText("Von (optional)");
    await user.type(from, "22:00");
    await send(user);
    const line = await screen.findByRole("alert");
    expect(line.textContent).toContain("Beginn und Ende");
    expect(line.className.split(" ")).not.toContain("border");
    expect(markedBy(from, line)).toBe(true);
    expect(markedBy(screen.getByLabelText("Bis (optional)"), line)).toBe(true);
    expect(markedBy(screen.getByLabelText("Messung überfällig nach"), line)).toBe(false);
  });

  it("US-QS-32 · SG-FORM-05 days outside 1 to 365 stand at the days field and keep the value", async () => {
    fakeServer();
    const user = userEvent.setup();
    show("/?sheet=times");
    const days = await screen.findByLabelText<HTMLInputElement>("Messung überfällig nach");
    await user.clear(days);
    await user.type(days, "0");
    await send(user);
    const line = await screen.findByRole("alert");
    expect(markedBy(days, line)).toBe(true);
    expect(markedBy(screen.getByLabelText("Von (optional)"), line)).toBe(false);
    expect(days.value).toBe("0");
  });

  it("US-QS-32 · SG-STATE-03 a refusal of the server is the error notice with its mark", async () => {
    fakeServer();
    vi.mocked(fetch).mockImplementation(async (_url, init) =>
      init?.method === "PUT"
        ? response(500, { error: { code: "internal", text: "x" } })
        : response(200, SAVED),
    );
    const user = userEvent.setup();
    show("/?sheet=times");
    await screen.findByLabelText("Messung überfällig nach");
    await send(user);
    expect(hasErrorMark(await screen.findByRole("alert"))).toBe(true);
  });
});

describe("US-MON-08 · US-QS-32 a saved reminder form closes its sheet (SG-SHEET-01, SG-FEED-01)", () => {
  const FORMS = [
    {
      row: /^Wann erinnern\?/,
      field: "Uhrzeit der täglichen Prüfung",
      save: "Erinnerungen sichern",
      message: "Erinnerungen gesichert.",
    },
    {
      row: /^Erinnerungen aussetzen/,
      field: "Gießen pausiert bis",
      save: "Pausen sichern",
      message: "Pausen gesichert.",
    },
  ];

  it.each(FORMS)(
    "US-MON-08 · US-QS-32 after '$save' the sheet is gone, the result is said once and the focus is on its row",
    async ({ row, field, save, message }) => {
      fakeServer();
      const user = userEvent.setup();
      show("/");
      await user.click(await screen.findByRole("button", { name: row }));
      await screen.findByLabelText(field);
      await user.click(screen.getByRole("button", { name: save }));
      await waitFor(() => expect(screen.queryByLabelText(field)).toBeNull());
      await waitFor(() => expect(said()).toBe(message));
      expect(screen.getAllByText(message)).toHaveLength(1);
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole("button", { name: row })),
      );
    },
  );

  it.each(FORMS)(
    "US-MON-08 · US-QS-32 a refused '$save' keeps the sheet open with its alert and says nothing",
    async ({ row, field, save, message }) => {
      fakeServer();
      vi.mocked(fetch).mockImplementation(async (_url, init) =>
        init?.method === "PUT"
          ? response(500, { error: { code: "internal", text: "x" } })
          : response(200, SAVED),
      );
      const user = userEvent.setup();
      show("/");
      await user.click(await screen.findByRole("button", { name: row }));
      await screen.findByLabelText(field);
      await user.click(screen.getByRole("button", { name: save }));
      await screen.findByRole("alert");
      expect(screen.getByLabelText(field)).toBeTruthy();
      expect(said()).not.toContain(message);
    },
  );
});
