// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MeasurementRow, MeasurementView } from "@pflanzendex/core";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/shared/data";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { MeasurePage } from "../../measure/measure-page/measure-page";
import { PlantGrowthPage } from "../plant-growth-page/plant-growth-page";
import { PlantGrowthSince } from "./plant-growth";

// US-ACH-05 (#3335): "N cm seit <Datum>" under "Letzte Messung" on the plant page, from the growth answer of the
// server (the computation of the announcement, P-01).

const json = (status: number, body: unknown) => Response.json(body, { status });
const TOKEN = async () => "tok";
const API = "http://api";

const row = (id: string, date: string, value: number) =>
  ({
    id,
    specimenId: "e1",
    date,
    value,
    quality: "healthy",
    note: null,
    ratedBy: "keeper",
    photo: null,
  }) satisfies MeasurementRow;
const OLD = () => row("m1", "2026-08-01", 20);
const NEW = () => row("m2", "2026-11-13", 23);
const newestFirst = (rows: MeasurementRow[]) =>
  [...rows].sort((a, b) => b.date.localeCompare(a.date));

const view = (rows: MeasurementRow[]): MeasurementView => ({
  specimenId: "e1",
  status: "plant",
  growthMeasure: "height",
  etiolationSigns: null,
  measurements: rows,
  last: rows[0] ?? null,
  lastRating: rows[0]?.quality ?? null,
  growth: { count: rows.length, ratePerYear: null, trend: null, signal: null },
});

/** The growth answer of the fake server: the newest minus the oldest reading it holds (the server computes, the web shows). */
function growthOf(rows: MeasurementRow[]) {
  const sorted = newestFirst(rows);
  const newest = sorted[0];
  const oldest = sorted.at(-1);
  if (sorted.length < 2 || !newest || !oldest) return { kind: "unknown" };
  const growth = newest.value - oldest.value;
  if (growth <= 0) return { kind: "none" };
  return { kind: "moment", since: oldest.date, growth, ratePerYear: 12, record: null };
}

type Server = {
  rows: MeasurementRow[];
  /** Answers the next growth reads instead of the rows. */
  growth?: () => Response | Promise<Response>;
  growthReads: number;
};

function write(server: Server, method: string, path: string, body: unknown): Response {
  if (method === "POST") {
    const sent = body as MeasurementRow;
    const made = { ...row("m3", sent.date ?? "2026-12-01", sent.value) };
    server.rows = [...server.rows, made];
    const restored = path.endsWith("/restore");
    if (restored) server.rows = [...server.rows.slice(0, -1), { ...sent }];
    return json(201, restored ? sent : made);
  }
  const id = path.split("/").at(-1);
  const found = server.rows.find((r) => r.id === id);
  if (!found) return json(404, { error: { code: "measurement.not_found", text: "x" } });
  if (method === "DELETE") {
    server.rows = server.rows.filter((r) => r !== found);
    return json(200, found);
  }
  const changed = { ...found, ...(body as object) } as MeasurementRow;
  server.rows = server.rows.map((r) => (r === found ? changed : r));
  return json(200, changed);
}

function serve(rows: MeasurementRow[], growth?: Server["growth"]): Server {
  const server: Server = { rows: [...rows], growthReads: 0, ...(growth ? { growth } : {}) };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? "GET";
      if (path === "/achievements/growth/e1") {
        server.growthReads += 1;
        if (server.growth) return server.growth();
        return json(200, { calmMode: false, latest: growthOf(server.rows), records: [] });
      }
      if (method !== "GET")
        return write(server, method, path, init?.body ? JSON.parse(String(init.body)) : undefined);
      if (path === "/specimens/e1/measurements") return json(200, view(newestFirst(server.rows)));
      return json(404, { error: { code: "input.invalid", text: "x" } });
    }),
  );
  return server;
}

const since = <PlantGrowthSince api={API} token={TOKEN} specimenId="e1" />;

function show(children: ReactElement = since, client: QueryClient = createQueryClient()) {
  const utils = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...utils, client };
}

/** The line as the keeper reads it, or `null`; the hidden place of a line on its way is no line. */
const line = () =>
  screen.queryByText((_, e) => e?.tagName === "P" && /cm seit/.test(plain(e.textContent)));
const figure = () => plain(line()?.textContent ?? "");
const KEY = ["care", "measurements", "e1"];

beforeEach(() => {
  setViewportWidth(1024);
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-ACH-05 the growth since the first reading under 'Letzte Messung' on the plant page (#3335)", () => {
  it("US-ACH-05 shows 'N cm seit <Datum>' as plain text, with no live region and no role: the sheet already says it", async () => {
    serve([NEW(), OLD()]);
    const { container } = show();
    await waitFor(() => expect(figure()).toBe("3 cm seit 01.08.2026"));
    expect(container.querySelector("[aria-live], [role]")).toBeNull();
    expect(line()?.getAttribute("aria-hidden")).toBeNull();
  });

  it.each([
    ["unknown growth (one reading)", [OLD()], undefined],
    ["no growth", [row("m2", "2026-11-13", 20), OLD()], undefined],
    ["no reading", [], undefined],
    ["calm mode", [NEW(), OLD()], () => json(200, { calmMode: true })],
    ["a failed read", [NEW(), OLD()], () => json(500, { error: { code: "server.error" } })],
  ])("US-ACH-05 · P-08 shows nothing and takes no room for %s", async (_name, rows, growth) => {
    const server = serve(rows, growth);
    const { container, client } = show();
    await waitFor(() => expect(server.growthReads).toBe(1));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(container.innerHTML).toBe("");
  });

  it("US-ACH-05 · DS-54 while a newer answer is on its way the old figure is gone and its line keeps the place, hidden", async () => {
    const server = serve([NEW(), OLD()]);
    const { container, client } = show();
    await waitFor(() => expect(figure()).toBe("3 cm seit 01.08.2026"));
    let open: (r: Response) => void = () => undefined;
    server.growth = () => new Promise<Response>((resolve) => (open = resolve));
    act(() => void client.invalidateQueries({ queryKey: KEY }));
    await waitFor(() => expect(line()).toBeNull());
    const held = container.querySelector("p");
    expect(held?.getAttribute("aria-hidden")).toBe("true");
    expect(held?.textContent).toBe("\u00a0");
    open(
      json(200, {
        calmMode: false,
        latest: { kind: "moment", since: "2026-08-01", growth: 5, ratePerYear: 12, record: null },
        records: [],
      }),
    );
    await waitFor(() => expect(figure()).toBe("5 cm seit 01.08.2026"));
  });

  it("US-ACH-05 · US-QS-30 a copy that cannot be read again (no network) shows no figure", async () => {
    const server = serve([NEW(), OLD()]);
    const { container, client } = show();
    await waitFor(() => expect(figure()).toBe("3 cm seit 01.08.2026"));
    server.growth = () => Promise.reject(new TypeError("Failed to fetch"));
    await act(() => client.invalidateQueries({ queryKey: KEY }));
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
});

describe("US-ACH-05 the figure follows each write of a reading (#3335)", () => {
  const page = (
    <>
      <PlantGrowthSince api={API} token={TOKEN} specimenId="e1" />
      <PlantGrowthPage api={API} token={TOKEN} specimenId="e1" />
    </>
  );
  const open = async (user: ReturnType<typeof userEvent.setup>, action: string) => {
    const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
    await user.click(within(list).getByRole("button", { name: /^23\u00a0cm/ }));
    await user.click(await screen.findByRole("button", { name: action }));
  };
  const showPage = () => show(<AnnouncerProvider>{page}</AnnouncerProvider>);

  it("US-ACH-05 · US-WAC-08 an edited reading changes the figure", async () => {
    serve([NEW(), OLD()]);
    const user = userEvent.setup();
    showPage();
    await waitFor(() => expect(figure()).toBe("3 cm seit 01.08.2026"));
    await open(user, "Bearbeiten");
    const sheet = await screen.findByRole("dialog", { name: "Messung" });
    const value = within(sheet).getByLabelText(/Messwert/);
    await user.clear(value);
    await user.type(value, "27,5");
    await user.click(within(document.body).getByRole("button", { name: "Messung sichern" }));
    await waitFor(() => expect(figure()).toBe("7,5 cm seit 01.08.2026"));
  });

  it("US-ACH-05 · US-WAC-08 a deleted reading removes the figure, and its undo brings it back", async () => {
    serve([NEW(), OLD()]);
    const user = userEvent.setup();
    showPage();
    await waitFor(() => expect(figure()).toBe("3 cm seit 01.08.2026"));
    await open(user, "Löschen");
    await waitFor(() => expect(line()).toBeNull());
    await user.click(
      await screen.findByRole("button", { name: "Rückgängig: Messung vom 13.11.2026" }),
    );
    await waitFor(() => expect(figure()).toBe("3 cm seit 01.08.2026"));
  });

  it("US-ACH-05 · US-WAC-01 a reading saved in the sheet 'Messen' shows the figure on the page", async () => {
    serve([OLD()]);
    const user = userEvent.setup();
    const specimen = { id: "e1", name: "Bogenhanf" };
    show(
      <AnnouncerProvider>
        <PlantGrowthSince api={API} token={TOKEN} specimenId="e1" />
        <MeasurePage
          api={API}
          token={TOKEN}
          specimen={specimen}
          onBack={vi.fn()}
          onDone={vi.fn()}
        />
      </AnnouncerProvider>,
    );
    await screen.findByLabelText(/Messwert/);
    expect(line()).toBeNull();
    await user.type(screen.getByLabelText(/Messwert/), "26,5");
    await user.click(screen.getByRole("button", { name: "Messung sichern" }));
    await waitFor(() => expect(figure()).toBe("6,5 cm seit 01.08.2026"));
  });
});
