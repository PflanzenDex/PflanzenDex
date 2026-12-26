// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MeasurementRow, MeasurementView } from "@pflanzendex/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/shared/data";
import { Context } from "@/shared/platform/announcer/context";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";
import { PlantGrowthPage } from "../plant-growth-page";

const json = (status: number, body: unknown) => Response.json(body, { status });
const TOKEN = async () => "tok";
const API = "http://api";

const row = (id: string, date: string, value: number, extra: Partial<MeasurementRow> = {}) =>
  ({
    id,
    specimenId: "e1",
    date,
    value,
    quality: "healthy",
    note: null,
    ratedBy: "keeper",
    photo: null,
    ...extra,
  }) satisfies MeasurementRow;
const view = (measurements: MeasurementRow[]): MeasurementView => ({
  specimenId: "e1",
  status: "plant",
  growthMeasure: "height",
  etiolationSigns: null,
  measurements,
  last: measurements[0] ?? null,
  lastRating: measurements[0]?.quality ?? null,
  growth: { count: measurements.length, ratePerYear: null, trend: null, signal: null },
});

type Call = { method: string; path: string; body: unknown; key: string | null };
const newestFirst = (rows: MeasurementRow[]) =>
  [...rows].sort((a, b) => b.date.localeCompare(a.date));

/** The readings the test server holds, and its own rules for the list, the correction, the deletion and the restore. */
function answer(store: { rows: MeasurementRow[] }, method: string, path: string, body: unknown) {
  if (method === "GET" && path === "/specimens/e1/measurements")
    return json(200, view(newestFirst(store.rows)));
  if (path === "/specimens/e1/measurements/restore" && method === "POST") {
    const back = { ...(body as MeasurementRow & { timeZone?: string }) };
    delete back.timeZone;
    store.rows = [...store.rows, back];
    return json(201, back);
  }
  const one = /^\/specimens\/e1\/measurements\/([^/]+)$/.exec(path);
  const found = store.rows.find((r) => r.id === one?.[1]);
  if (found && method === "PUT") {
    const changed = { ...found, ...(body as object) } as MeasurementRow;
    store.rows = store.rows.map((r) => (r.id === found.id ? changed : r));
    return json(200, changed);
  }
  if (found && method === "DELETE") {
    store.rows = store.rows.filter((r) => r.id !== found.id);
    return json(200, found);
  }
  return json(404, { error: { code: "measurement.not_found", text: "x" } });
}

/**
 * A server that keeps the readings: it answers the list, the correction, the deletion with its snapshot and the restore, and
 * records every write with its repeat-guard key. `routes` ("METHOD path") answer instead of the server's own rule.
 */
function server(initial: MeasurementRow[], routes: Record<string, () => Response> = {}): Call[] {
  const store = { rows: [...initial] };
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      const method = init?.method ?? "GET";
      const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (method !== "GET")
        calls.push({
          method,
          path: u.pathname,
          body,
          key: new Headers(init?.headers).get("Idempotency-Key"),
        });
      return routes[`${method} ${u.pathname}`]?.() ?? answer(store, method, u.pathname, body);
    }),
  );
  return calls;
}

const announce = vi.fn<(text: string, shown?: string | null) => void>();
function show() {
  return render(
    <Context.Provider
      value={{
        announce,
        buffer: async () => ({ ok: true as const, value: undefined }),
        note: null,
      }}
    >
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter>
          <PlantGrowthPage api={API} token={TOKEN} specimenId="e1" />
        </MemoryRouter>
      </QueryClientProvider>
    </Context.Provider>,
  );
}
beforeEach(() => {
  setViewportWidth(1024);
  announce.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const M2 = () => row("m2", "2026-11-13", 26);
const M1 = () => row("m1", "2026-10-05", 25);
const openRow = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) =>
  user.click(
    within(await screen.findByRole("grid", { name: "Messungen und Fotos" })).getByRole("button", {
      name,
    }),
  );
const NEWEST = /^26\u00a0cm · 13\.11\.2026/;
const UNDO = "Rückgängig: Messung vom 13.11.2026";

describe("US-WAC-08 a reading of the page Verlauf opens its actions", () => {
  it('US-WAC-08 a reading row is a button that opens a sheet named by the reading, with "Bearbeiten" and "Löschen"', async () => {
    server([M2(), M1()]);
    const user = userEvent.setup();
    show();
    const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
    expect(within(list).getAllByRole("button")).toHaveLength(2);
    await openRow(user, NEWEST);
    const sheet = await screen.findByRole("dialog", { name: "26\u00a0cm · 13.11.2026" });
    expect(within(sheet).getByRole("button", { name: "Bearbeiten" })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Löschen" })).toBeTruthy();
  });

  it("US-WAC-08 · SG-SHEET-08 Esc closes the sheet and the focus returns to the row that opened it", async () => {
    server([M2(), M1()]);
    const user = userEvent.setup();
    show();
    await openRow(user, NEWEST);
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: NEWEST }));
  });

  it("US-WAC-08 a reading of the chart opens the same sheet, and the chart is reached by keyboard with one tab stop and the arrow keys", async () => {
    server([M2(), M1()]);
    const user = userEvent.setup();
    show();
    const chart = await screen.findByRole("group", { name: /Messverlauf: 2 Messungen/ });
    const points = within(chart).getAllByRole("button");
    expect(points.map((p) => p.getAttribute("aria-label"))).toEqual([
      "25\u00a0cm vom 05.10.2026",
      "26\u00a0cm vom 13.11.2026",
    ]);
    // One tab stop for the whole curve (roving), 44 px targets (SG-TOUCH-01).
    expect(points.map((p) => p.tabIndex)).toEqual([-1, 0]);
    expect(points.every((p) => p.className.includes("size-11"))).toBe(true);
    points[1]?.focus();
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(points[0]);
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "25\u00a0cm · 05.10.2026" })).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(points[0]);
  });
});

describe("US-WAC-08 Bearbeiten corrects the value and the date", () => {
  const edit = async (user: ReturnType<typeof userEvent.setup>) => {
    await openRow(user, NEWEST);
    await user.click(await screen.findByRole("button", { name: "Bearbeiten" }));
    return screen.findByRole("dialog", { name: "Messung bearbeiten" });
  };

  it("US-WAC-08 the form has the stored value and date, and its sheet is named Messung bearbeiten", async () => {
    server([row("m2", "2026-11-13", 26.5), M1()]);
    const user = userEvent.setup();
    show();
    await openRow(user, /^26,5\u00a0cm/);
    await user.click(await screen.findByRole("button", { name: "Bearbeiten" }));
    const sheet = await screen.findByRole("dialog", { name: "Messung bearbeiten" });
    expect((within(sheet).getByLabelText(/Messwert/) as HTMLInputElement).value).toBe("26,5");
    expect((within(sheet).getByLabelText("Datum") as HTMLInputElement).value).toBe("13.11.2026");
    expect(within(sheet).queryByLabelText(/Qualität|Notiz/)).toBeNull();
  });

  it('US-WAC-08 "Sichern" sends the correction, the sheet closes and the row, the curve and the growth follow', async () => {
    const calls = server([M2(), M1()]);
    const user = userEvent.setup();
    show();
    const sheet = await edit(user);
    const value = within(sheet).getByLabelText(/Messwert/);
    await user.clear(value);
    await user.type(value, "27,5");
    await user.click(within(document.body).getByRole("button", { name: "Messung sichern" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({
      method: "PUT",
      path: "/specimens/e1/measurements/m2",
      body: { value: 27.5, date: "2026-11-13", timeZone: expect.any(String) },
    });
    expect(calls[0]?.key).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const list = screen.getByRole("grid", { name: "Messungen und Fotos" });
    await waitFor(() =>
      expect(plain(within(list).getAllByRole("row")[0]?.textContent)).toContain(
        "27,5 cm · 13.11.2026",
      ),
    );
    expect(document.querySelector("[data-newest]")?.textContent).toMatch(/27,5.cm/);
    expect(announce).toHaveBeenCalledWith("Messung vom 13.11.2026 gesichert.");
  });

  it("US-WAC-08 the value is checked as in the Messen form: a step of 0,5, and nothing is sent", async () => {
    const calls = server([M2(), M1()]);
    const user = userEvent.setup();
    show();
    const sheet = await edit(user);
    const value = within(sheet).getByLabelText("Messwert");
    // SG-FORM-01: the unit stands as a suffix inside the field, not in the label.
    expect(value.parentElement?.textContent).toBe("cm");
    await user.clear(value);
    await user.type(value, "12,3");
    await user.click(screen.getByRole("button", { name: "Messung sichern" }));
    expect((await within(sheet).findByRole("alert")).textContent).toContain("Schritten von 0,5");
    expect(calls).toHaveLength(0);
  });

  it("US-WAC-08 an emptied date is refused in the form, the field is marked and nothing is sent", async () => {
    const calls = server([M2(), M1()]);
    const user = userEvent.setup();
    show();
    const sheet = await edit(user);
    const date = within(sheet).getByLabelText("Datum");
    await user.clear(date);
    await user.click(screen.getByRole("button", { name: "Messung sichern" }));
    expect((await within(sheet).findByRole("alert")).textContent).toContain(
      "Gib ein Datum an, das es gibt",
    );
    expect(date.getAttribute("aria-invalid")).toBe("true");
    expect(calls).toHaveLength(0);
  });

  it("US-WAC-08 · P-10 a refusal shows the German text of its code at the form and the input stays", async () => {
    server([M2(), M1()], {
      "PUT /specimens/e1/measurements/m2": () =>
        json(409, { error: { code: "measurement.exists", text: "raw" } }),
    });
    const user = userEvent.setup();
    show();
    const sheet = await edit(user);
    const value = within(sheet).getByLabelText(/Messwert/);
    await user.clear(value);
    await user.type(value, "27");
    await user.click(screen.getByRole("button", { name: "Messung sichern" }));
    const alert = await within(sheet).findByRole("alert");
    expect(alert.textContent).toContain("Diese Messung steht schon wieder im Verlauf.");
    expect(alert.textContent).not.toContain("raw");
    expect((value as HTMLInputElement).value).toBe("27");
    expect(screen.getByRole("dialog", { name: "Messung bearbeiten" })).toBeTruthy();
  });

  it('US-WAC-08 "Abbrechen" leaves the reading as it was', async () => {
    const calls = server([M2(), M1()]);
    const user = userEvent.setup();
    show();
    await edit(user);
    await user.click(screen.getByRole("button", { name: "Abbrechen" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls).toHaveLength(0);
  });
});

describe("US-WAC-08 Löschen deletes at once, with the undo in the place of the row (SG-SHEET-06, SG-FEED-03)", () => {
  const remove = async (user: ReturnType<typeof userEvent.setup>) => {
    await openRow(user, NEWEST);
    await user.click(await screen.findByRole("button", { name: "Löschen" }));
  };

  it("US-WAC-08 Löschen sends the delete at once, with no question, and the sheet closes", async () => {
    const calls = server([M2(), M1()]);
    const user = userEvent.setup();
    show();
    await remove(user);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ method: "DELETE", path: "/specimens/e1/measurements/m2" });
    expect(calls[0]?.key).toBeTruthy();
    expect(screen.queryByText(/Wirklich|endgültig/)).toBeNull();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it('US-WAC-08 the row turns in place into "Gelöscht · Rückgängig", said once, and the curve and the growth follow', async () => {
    server([M2(), M1(), row("m0", "2026-09-01", 20)]);
    const user = userEvent.setup();
    show();
    await remove(user);
    const undo = await screen.findByRole("button", { name: UNDO });
    expect(undo.textContent).toBe("Rückgängig");
    const list = screen.getByRole("grid", { name: "Messungen und Fotos" });
    const items = within(list).getAllByRole("row");
    expect(items).toHaveLength(3);
    expect(plain(items[0]?.textContent)).toBe("Gelöscht · Rückgängig");
    expect(plain(items[1]?.textContent)).toContain("25 cm · 05.10.2026");
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith("Messung vom 13.11.2026 gelöscht.");
    // The chart is drawn from the readings that are left: the deleted one is no point.
    await waitFor(() =>
      expect(
        within(screen.getByRole("group", { name: /Messverlauf/ }))
          .getAllByRole("button")
          .map((b) => b.getAttribute("aria-label")),
      ).toEqual(["20\u00a0cm vom 01.09.2026", "25\u00a0cm vom 05.10.2026"]),
    );
  });

  it("US-WAC-08 the undo takes the keyboard focus, so it is not lost with the row", async () => {
    server([M2(), M1()]);
    const user = userEvent.setup();
    show();
    await remove(user);
    const undo = await screen.findByRole("button", { name: UNDO });
    await waitFor(() => expect(document.activeElement).toBe(undo));
  });

  it("US-WAC-08 a reading deleted from a point of the curve leaves the focus on its undo too", async () => {
    server([M2(), M1()]);
    const user = userEvent.setup();
    show();
    const chart = await screen.findByRole("group", { name: /Messverlauf/ });
    await user.click(within(chart).getByRole("button", { name: /^26\u00a0cm vom/ }));
    await user.click(await screen.findByRole("button", { name: "Löschen" }));
    const undo = await screen.findByRole("button", { name: UNDO });
    await waitFor(() => expect(document.activeElement).toBe(undo));
  });

  it("US-WAC-08 · P-03 Rückgängig sends the snapshot of the deleted reading to the restore and the row is back", async () => {
    const calls = server([M2(), M1()]);
    const user = userEvent.setup();
    show();
    await remove(user);
    await user.click(await screen.findByRole("button", { name: UNDO }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toMatchObject({
      method: "POST",
      path: "/specimens/e1/measurements/restore",
      body: { ...M2(), timeZone: expect.any(String) },
    });
    expect(calls[1]?.key).toBeTruthy();
    expect(calls[1]?.key).not.toBe(calls[0]?.key);
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull());
    const list = screen.getByRole("grid", { name: "Messungen und Fotos" });
    await waitFor(() =>
      expect(plain(within(list).getAllByRole("row")[0]?.textContent)).toContain(
        "26 cm · 13.11.2026",
      ),
    );
    expect(announce).toHaveBeenLastCalledWith("Messung vom 13.11.2026 ist wieder eingetragen.");
  });

  it("US-WAC-08 · P-10 a refused undo keeps the row with the German text of its code, and a second try is possible", async () => {
    server([M2(), M1()], {
      "POST /specimens/e1/measurements/restore": () =>
        json(409, { error: { code: "measurement.exists", text: "raw" } }),
    });
    const user = userEvent.setup();
    show();
    await remove(user);
    await user.click(await screen.findByRole("button", { name: UNDO }));
    const list = screen.getByRole("grid", { name: "Messungen und Fotos" });
    await waitFor(() =>
      expect(within(list).getByRole("alert").textContent).toContain(
        "Diese Messung steht schon wieder im Verlauf.",
      ),
    );
    expect(plain(within(list).getAllByRole("row")[0]?.textContent)).toContain("Gelöscht");
    expect(screen.getByRole("button", { name: UNDO })).toBeTruthy();
  });

  it('US-WAC-08 a refused delete shows the German text at "Löschen" in the sheet, and the row stays a row', async () => {
    server([M2(), M1()], {
      "DELETE /specimens/e1/measurements/m2": () =>
        json(404, { error: { code: "measurement.not_found", text: "raw" } }),
    });
    const user = userEvent.setup();
    show();
    await remove(user);
    const sheet = screen.getByRole("dialog");
    expect((await within(sheet).findByRole("alert")).textContent).toContain(
      "Diese Messung gibt es nicht mehr.",
    );
    expect(within(sheet).queryByText("raw")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
    // The sheet stays open over the page, so the row is behind it (hidden from the reading order, still a row button).
    expect(screen.getByRole("button", { name: NEWEST, hidden: true })).toBeTruthy();
  });

  it("US-WAC-08 · SG-FEED-03 the undo stays for 8 seconds and then the row is gone for good", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server([M2(), M1()]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    show();
    await remove(user);
    await screen.findByRole("button", { name: UNDO });
    await act(async () => void vi.advanceTimersByTime(7_000));
    expect(screen.queryByRole("button", { name: UNDO })).not.toBeNull();
    await act(async () => void vi.advanceTimersByTime(1_500));
    expect(screen.queryByRole("button", { name: UNDO })).toBeNull();
  });

  it("US-WAC-08 · P-09 the last reading is deleted: the undo stays in place, and the empty page follows after it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server([M2()]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    show();
    await remove(user);
    await screen.findByRole("button", { name: UNDO });
    expect(screen.queryByText("Noch keine Messung.")).toBeNull();
    await act(async () => void vi.advanceTimersByTime(8_500));
    expect(await screen.findByText("Noch keine Messung.")).toBeTruthy();
  });
});

describe("US-QS-30 'Rückgängig' of a deleted reading needs a connection (US-WAC-08)", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · offline the undo says why and sends nothing; online it is active again", async () => {
    const calls = server([M2(), M1()]);
    const user = userEvent.setup();
    show();
    await openRow(user, NEWEST);
    await user.click(await screen.findByRole("button", { name: "Löschen" }));
    const undo = await screen.findByRole("button", { name: UNDO });
    goOffline();
    expectInactiveOffline(undo);
    await user.click(undo);
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);
    goOnline();
    expect(undo.hasAttribute("aria-disabled")).toBe(false);
  });
});
