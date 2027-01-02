// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { treatmentIdOf } from "@/shared/patterns/navigation/navigation/navigation";
import { ATTENTION_CLASSES } from "../../shared/notices";
import { TreatmentStack } from "./treatment-stack";

const API = "http://api";
const token = async () => "tok";
const DONE_TEXT =
  "Diese Behandlung ist schon erledigt und lässt sich nicht mehr ändern. Du findest sie unter „Erledigt“.";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const treatment = (id: string, name: string) => ({
  id,
  specimenId: `s-${id}`,
  specimenName: name,
  reason: `Grund ${id}`,
  agent: null as string | null,
  dueAt: "2026-10-01",
  status: { kind: "overdue", days: 2, text: "2 Tage überfällig" },
});

type Sent = { method: string; path: string; body: unknown };

/** The open list of the server; a write takes its row away or moves it, so the next read shows the change. */
function fakeServer(options: { refuseMove?: boolean; refuseDelete?: boolean } = {}) {
  let open = [treatment("a", "Aloe"), treatment("b", "Efeu")];
  const sent: Sent[] = [];
  const answer = (method: string, path: string, body: unknown) => {
    const moved = /^\/treatments\/([^/]+)\/date$/.exec(path);
    if (moved && method === "PUT") {
      if (options.refuseMove) {
        open = open.filter((r) => r.id !== moved[1]);
        return response(409, { error: { code: "treatment.already_done", text: DONE_TEXT } });
      }
      const { date } = body as { date: string };
      open = open.map((r) => (r.id === moved[1] ? { ...r, dueAt: date } : r));
      return response(200, { treatment: open.find((r) => r.id === moved[1]) });
    }
    const one = /^\/treatments\/([^/]+)$/.exec(path);
    if (one && method === "DELETE") {
      if (options.refuseDelete)
        return response(409, { error: { code: "treatment.already_done", text: DONE_TEXT } });
      open = open.filter((r) => r.id !== one[1]);
      return response(200, { treatmentId: one[1] });
    }
    if (path === "/treatments") return response(200, { treatments: open });
    if (path === "/treatments/done") return response(200, { treatments: [] });
    if (path === "/specimens/treatable") return response(200, { specimens: [] });
    return response(404, {});
  };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? "GET";
      const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
      if (method !== "GET") sent.push({ method, path, body });
      return answer(method, path, body);
    }),
  );
  return sent;
}

function Harness() {
  const { pathname } = useLocation();
  return (
    <>
      <TreatmentStack
        api={API}
        token={token}
        treatment={treatmentIdOf(pathname)}
        title="Behandlungen"
        back={{ label: "Zurück zu Heute", onBack: () => undefined }}
        onPlan={() => undefined}
      />
      <output data-testid="address">{pathname}</output>
    </>
  );
}

const show = (path = "/today/treatments") =>
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={[path]}>
        <Harness />
      </MemoryRouter>
    </AnnouncerProvider>,
  );
const address = () => screen.getByTestId("address").textContent;
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("US-BEH-01 · SG-NAV-04 the page of one treatment", () => {
  it("US-BEH-01 a direct link shows plant, reason, agent, date and status, with the way to the plant", async () => {
    fakeServer();
    show("/today/treatments/a");
    await heading("Behandlung");
    const plant = await screen.findByRole("link", { name: /Aloe/ });
    expect(plant.getAttribute("href")).toMatch(/^\/collection\/.*s-a$/);
    for (const text of ["Grund a", "kein Mittel", "01.10.2026", "2 Tage überfällig"])
      expect(document.body.textContent?.replace(/\u00a0/g, " ")).toContain(text);
  });

  it("US-BEH-02 the status of an overdue date stands in the amber chip of its list row", async () => {
    fakeServer();
    show("/today/treatments/a");
    await heading("Behandlung");
    const chip = await screen.findByText(/überfällig/);
    for (const name of ATTENTION_CLASSES.split(" ")) expect(chip.classList).toContain(name);
  });

  it("US-BEH-01 a row of the list opens the page, and the chevron leads back to the list", async () => {
    fakeServer();
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("link", { name: /Efeu/ }));
    expect(address()).toBe("/today/treatments/b");
    await heading("Behandlung");
    await user.click(screen.getByRole("button", { name: "Zurück zu Behandlungen" }));
    await waitFor(() => expect(address()).toBe("/today/treatments"));
    await screen.findByRole("link", { name: /Aloe/ });
  });

  it("US-QS-32 P-09 an address without an open treatment says so and leads to the list", async () => {
    fakeServer();
    const user = userEvent.setup();
    show("/today/treatments/missing");
    await screen.findByText("Diese Behandlung ist nicht offen");
    await user.click(screen.getByRole("link", { name: "Zu den Behandlungen" }));
    expect(address()).toBe("/today/treatments");
  });
});

describe("US-BEH-01 moving one date", () => {
  it("US-BEH-01 · SG-BTN-05 the sheet is filled with the date, confirms only a change and moves this date alone", async () => {
    const sent = fakeServer();
    const user = userEvent.setup();
    show("/today/treatments/a");
    await user.click(await screen.findByRole("button", { name: "Verschieben" }));
    const date = await screen.findByLabelText<HTMLInputElement>("Datum");
    expect(date.value).toBe("01.10.2026");
    const save = screen.getByRole("button", { name: "Termin sichern" });
    expect(save.getAttribute("aria-disabled")).toBe("true");
    await user.clear(date);
    await user.type(date, "05.10.2026");
    await user.click(save);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent).toEqual([
      { method: "PUT", path: "/treatments/a/date", body: { date: "2026-10-05" } },
    ]);
    await waitFor(() => expect(document.body.textContent).toContain("05.10.2026"));
  });

  it("US-BEH-01 · P-10 a refused move keeps the sheet with the typed date and says why", async () => {
    fakeServer({ refuseMove: true });
    const user = userEvent.setup();
    show("/today/treatments/a");
    await user.click(await screen.findByRole("button", { name: "Verschieben" }));
    const date = await screen.findByLabelText<HTMLInputElement>("Datum");
    await user.clear(date);
    await user.type(date, "05.10.2026");
    await user.click(screen.getByRole("button", { name: "Termin sichern" }));
    await screen.findByText(DONE_TEXT);
    expect(screen.getByLabelText<HTMLInputElement>("Datum").value).toBe("05.10.2026");
  });
});

describe("US-BEH-01 · US-QS-32 · SG-FEED-03 deleting one date", () => {
  const remove = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole("button", { name: "Mehr" }));
    await user.click(await screen.findByRole("menuitem", { name: "Behandlung löschen" }));
    await waitFor(() => expect(address()).toBe("/today/treatments"));
    await screen.findByText("Gelöscht");
  };

  it("US-BEH-01 the page leaves for the list, and the request waits until the undo window ends", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const sent = fakeServer();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    show("/today/treatments/a");
    await remove(user);
    await act(async () => void vi.advanceTimersByTime(7_000));
    expect(sent).toEqual([]);
    await act(async () => void vi.advanceTimersByTime(1_500));
    await waitFor(() => expect(sent).toHaveLength(1));
    // No body at all: a write with an unknown field is refused (issue 2089).
    expect(sent[0]).toEqual({ method: "DELETE", path: "/treatments/a", body: null });
    await waitFor(() => expect(screen.queryByText("Gelöscht")).toBeNull());
    expect(screen.queryByRole("link", { name: /Aloe/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Efeu/ })).toBeTruthy();
  });

  it("US-BEH-01 · P-10 a refused delete brings the row back and says why", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fakeServer({ refuseDelete: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    show("/today/treatments/a");
    await remove(user);
    await act(async () => void vi.advanceTimersByTime(8_500));
    await screen.findByText(DONE_TEXT);
    await screen.findByRole("link", { name: /Aloe/ });
  });

  it("US-QS-32 'Rückgängig' brings the row back and sends nothing", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const sent = fakeServer();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    show("/today/treatments/a");
    await remove(user);
    await user.click(screen.getByRole("button", { name: /^Rückgängig/ }));
    await screen.findByRole("link", { name: /Aloe/ });
    await act(async () => void vi.advanceTimersByTime(9_000));
    expect(sent).toEqual([]);
  });
});
