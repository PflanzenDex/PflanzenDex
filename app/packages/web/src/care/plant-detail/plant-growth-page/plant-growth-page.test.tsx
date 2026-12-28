// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GrowthTrend, MeasurementRow, MeasurementView } from "@pflanzendex/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/shared/data";
import { plain } from "@/shared/testing/plain-text";
import { PlantGrowthPage } from "./plant-growth-page";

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
const NO_RATE: GrowthTrend = { count: 2, ratePerYear: null, trend: null, signal: null };
const view = (measurements: MeasurementRow[], growth: GrowthTrend): MeasurementView => ({
  specimenId: "e1",
  status: "plant",
  growthMeasure: "height",
  etiolationSigns: null,
  measurements,
  last: measurements[0] ?? null,
  lastRating: measurements[0]?.quality ?? null,
  growth,
});

function serve(body: MeasurementView) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/specimens/e1/measurements") return json(200, body);
      return json(404, { error: { code: "input.invalid", text: "x" } });
    }),
  );
}
function show(onMeasure?: () => void) {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <PlantGrowthPage
          api={API}
          token={TOKEN}
          specimenId="e1"
          {...(onMeasure ? { onMeasure } : {})}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SHORT = [row("m2", "2026-11-13", 26), row("m1", "2026-10-05", 25)];

describe("US-QS-32 · #1889 the page Verlauf of a plant: the growth line, the curve and the readings", () => {
  it("US-QS-32 · Q-34 before 90 days between two readings the growth line says unbekannt, gives its one reason and has no trend", async () => {
    serve(view(SHORT, NO_RATE));
    show();
    expect(await screen.findByText("Wachstum: unbekannt")).toBeTruthy();
    expect(screen.getByText("ab 90 Tagen zwischen zwei Messungen")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/cm\/Jahr|Trend:|Rate/);
  });

  it("US-QS-32 a known growth reads Wachstum with its rate and the trend, never 'Rate'", async () => {
    serve(view(SHORT, { count: 3, ratePerYear: 9.4, trend: "stable", signal: null }));
    show();
    expect(await screen.findByText("Wachstum: 9,4 cm/Jahr")).toBeTruthy();
    expect(screen.getByText("Trend: stabil")).toBeTruthy();
    expect(screen.queryByText(/Rate/)).toBeNull();
  });

  it("US-QS-32 · SG-CHART-01 the curve has its axes: first and last date, the range with its unit and the newest value", async () => {
    serve(view(SHORT, NO_RATE));
    show();
    const chart = await screen.findByRole("group", { name: /Messverlauf/ });
    expect(chart.getAttribute("aria-label")).toMatch(
      /2 Messungen von 05\.10\.2026 bis 13\.11\.2026/,
    );
    expect(document.querySelector("[data-time=first]")?.textContent).toBe("05.10.2026");
    expect(document.querySelector("[data-time=last]")?.textContent).toBe("13.11.2026");
    expect(document.querySelector("[data-range]")?.textContent).toMatch(/25.26.cm/);
    expect(document.querySelector("[data-newest]")?.textContent).toMatch(/26.cm/);
  });

  it("US-QS-32 the readings are rows with value and date as title and the condition as meta, newest first", async () => {
    serve(view([row("m3", "2026-11-13", 27, { quality: "etiolated" }), ...SHORT], NO_RATE));
    show();
    const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
    const items = within(list).getAllByRole("row");
    expect(items).toHaveLength(3);
    expect(plain(items[0]?.textContent)).toBe("27 cm · 13.11.2026 Vergeilt/dünn");
    expect(plain(items[1]?.textContent)).toBe("26 cm · 13.11.2026 Gesund");
    expect(plain(items[2]?.textContent)).toBe("25 cm · 05.10.2026 Gesund");
  });

  it("US-WAC-05 the row of a conspicuous reading says Auffällig", async () => {
    serve(view([row("m3", "2026-11-13", 27, { quality: "conspicuous" }), ...SHORT], NO_RATE));
    show();
    const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
    const [first] = within(list).getAllByRole("row");
    expect(plain(first?.textContent)).toBe("27 cm · 13.11.2026 Auffällig");
  });

  it("US-QS-32 a reading with a note carries it in its meta line", async () => {
    serve(
      view(
        [row("m2", "2026-11-13", 26, { note: "neues Blatt" }), SHORT[1] as MeasurementRow],
        NO_RATE,
      ),
    );
    show();
    const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
    expect(plain(within(list).getAllByRole("row")[0]?.textContent)).toContain(
      "Gesund · neues Blatt",
    );
  });

  it("US-WAC-08 · SG-TOUCH-02 · SG-LIST-04 a reading is a button that opens its sheet, no link, and still no photo form per row (F-0205 is a later step)", async () => {
    serve(view(SHORT, NO_RATE));
    show();
    const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
    expect(within(list).queryAllByRole("link")).toHaveLength(0);
    const rows = within(list).getAllByRole("button");
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(r.getAttribute("aria-haspopup")).toBe("dialog");
    expect(screen.queryByText(/Foto aufnehmen|Foto wählen|Foto hinzufügen/)).toBeNull();
  });

  it("US-QS-32 · SG-LIST-03 readings without any photo are plain rows of a settings list: no thumbnail box, no space kept for one", async () => {
    serve(view(SHORT, NO_RATE));
    show();
    const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
    expect(list.querySelector("[data-thumbnail], [data-thumbnail-space]")).toBeNull();
    // The hairline of the list starts at the text, 16 px, as the rows do (ROW_GROUP), not after a thumbnail that is not there.
    expect(list.className).toContain("[&>li+li]:before:inset-x-4");
    expect(list.className).not.toContain("left-[72px]");
  });

  it("US-QS-32 · SG-LIST-03 a reading with a photo has its thumbnail, and the readings without one keep its place empty: every title starts at the same edge", async () => {
    serve(
      view(
        [
          row("m3", "2026-11-20", 27),
          row("m2", "2026-11-13", 26, { photo: "m2.webp" }),
          SHORT[1] as MeasurementRow,
        ],
        NO_RATE,
      ),
    );
    show();
    const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
    const [first, withPhoto, last] = within(list).getAllByRole("row");
    // The thumbnail box is there at once (a placeholder until the private picture is loaded, SG-PHOTO-01).
    expect(withPhoto?.querySelector("[data-thumbnail]")).not.toBeNull();
    expect(withPhoto?.querySelector("[data-thumbnail-space]")).toBeNull();
    // The rows without a photo reserve the same 56 px, so the titles line up, and the hairline starts after it.
    for (const plain of [first, last]) {
      expect(plain?.querySelector("[data-thumbnail]")).toBeNull();
      expect(plain?.querySelector("[data-thumbnail-space]")).not.toBeNull();
    }
    expect(list.className).toContain("left-[72px]");
  });

  it("US-QS-32 · P-09 without a reading the page says so and offers the first one", async () => {
    serve(view([], { count: 0, ratePerYear: null, trend: null, signal: null }));
    const onMeasure = vi.fn();
    show(onMeasure);
    await userEvent.click(await screen.findByRole("button", { name: "Messung erfassen" }));
    expect(onMeasure).toHaveBeenCalledOnce();
    expect(screen.getByText("Noch keine Messung.")).toBeTruthy();
  });

  it("US-QS-32 · P-10 a failed load says so and offers a retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => json(500, { error: { code: "input.invalid", text: "x" } })),
    );
    show();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy(),
    );
  });

  it("US-QS-32 the readings sit under one heading 'Messungen' and the curve is not a second 'Verlauf'", async () => {
    serve(view(SHORT, NO_RATE));
    show();
    await screen.findByRole("group", { name: /Messverlauf/ });
    expect(screen.getByRole("heading", { name: "Messungen" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Verlauf" })).toBeNull();
  });
});
