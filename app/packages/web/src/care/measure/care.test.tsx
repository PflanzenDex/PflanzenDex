// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { cleanup, render as mount, screen, within } from "@testing-library/react";
import { createQueryClient, deviceTimeZone, setProfileTimeZone } from "../../shared/data";
import { renderToString as render } from "react-dom/server";
import { localToday, type MeasurementView, type MeasurementRow } from "@pflanzendex/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { measurementSchema, toMeasurementInput } from "../shared/schemas";
import { MeasureHint, MeasurementHeader } from "./measurement-header/measurement-header";
import { MeasureForm } from "./measure-form/measure-form";
import { MeasurePage } from "./measure-page/measure-page";
import { recordMeasurement, loadMeasurementView } from "../shared/api/measurements-api";

// React separates adjacent text parts with comments in server rendering; for text checks we remove them.
const renderToString = (e: Parameters<typeof render>[0]) => render(e).replaceAll("<!-- -->", "");
/** The fact line and the hint together, as the measure sheet shows them. */
function Both({ view }: { view: MeasurementView }) {
  return (
    <>
      <MeasurementHeader view={view} />
      <MeasureHint view={view} />
    </>
  );
}
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const measurement = (extra: Partial<MeasurementRow> = {}): MeasurementRow => ({
  id: "m1",
  specimenId: "e1",
  date: "2026-10-03",
  value: 12.5,
  quality: "healthy",
  note: null,
  ratedBy: "keeper",
  photo: null,
  ...extra,
});
const view = (extra: Partial<MeasurementView> = {}): MeasurementView => ({
  specimenId: "e1",
  status: "plant",
  growthMeasure: "rosette_diameter",
  etiolationSigns: "Rosette streckt sich.",
  measurements: [],
  last: null,
  lastRating: null,
  growth: { count: 0, ratePerYear: null, trend: null, signal: null },
  ...extra,
});
/** The schema decides; the first message it carries is what the form shows under the field. */
const checkInput = (f: Record<string, string>) => {
  const r = measurementSchema.safeParse(f);
  return r.success
    ? { ok: true as const, input: toMeasurementInput(r.data) }
    : { ok: false as const, text: r.error.issues[0]?.message ?? "" };
};
const fields = (extra: Record<string, string> = {}) => ({
  value: "12,5",
  date: "2026-10-03",
  quality: "healthy",
  note: "",
  ...extra,
});

afterEach(cleanup);

describe("US-WAC-01 client of the measure API", () => {
  it("records with bearer token, time zone of the device and a fresh Idempotency-Key", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(201, measurement()));
    const r = await recordMeasurement(
      { api: "http://api", token: "tok", fetchFn },
      "e1",
      {
        value: 12.5,
        quality: "healthy",
      },
      { key: "test-key" },
    );
    expect(r).toMatchObject({ ok: true, value: { value: 12.5 } });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toBe("http://api/specimens/e1/measurements");
    expect(init?.method).toBe("POST");
    const header = init?.headers as Record<string, string>;
    expect(header["Authorization"]).toBe("Bearer tok");
    expect(header["Idempotency-Key"]).toBeTruthy();
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({ value: 12.5, quality: "healthy" });
    expect(body["timeZone"]).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it("US-WAC-01 the request names the profile's time zone once one is chosen, not the device's (US-ACC-02)", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(201, measurement()));
    setProfileTimeZone("Pacific/Kiritimati");
    try {
      await recordMeasurement(
        { api: "http://api", token: "tok", fetchFn },
        "e1",
        {
          value: 12.5,
          quality: "healthy",
        },
        { key: "test-key" },
      );
    } finally {
      setProfileTimeZone(null);
    }
    const body = JSON.parse(String(fetchFn.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(body["timeZone"]).toBe("Pacific/Kiritimati");
  });

  it("an error of the API stays an error with code and text", async () => {
    const error = { code: "specimen.not_found", text: "Die Pflanze gibt es nicht." };
    const fetchFn = vi.fn<typeof fetch>(async () => response(404, { error }));
    const r = await recordMeasurement(
      { api: "http://api", token: "tok", fetchFn },
      "e1",
      {
        value: 1,
        quality: "healthy",
      },
      { key: "test-key" },
    );
    expect(r).toMatchObject({ ok: false, error: { code: "specimen.not_found" } });
  });

  it("loads the view of a specimen", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, view()));
    const r = await loadMeasurementView("http://api", "tok", "e1", fetchFn);
    expect(r).toMatchObject({ ok: true, value: { growthMeasure: "rosette_diameter" } });
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe("http://api/specimens/e1/measurements");
  });
});

describe("US-WAC-01 checking the input before sending", () => {
  it("accepts numbers with comma or point in the step 0.5 and builds the input", () => {
    expect(checkInput(fields())).toEqual({
      ok: true,
      input: { value: 12.5, quality: "healthy", date: "2026-10-03" },
    });
    expect(
      checkInput(fields({ value: " 7.5 ", note: " Neuer Trieb ", quality: "etiolated" })),
    ).toMatchObject({
      ok: true,
      input: { value: 7.5, quality: "etiolated", note: "Neuer Trieb" },
    });
  });

  it.each([
    ["1.500", 1500],
    ["1,5", 1.5],
    ["1.5", 1.5],
    ["10.000", 10000],
  ])("SG-FMT-02 · issue 1961 %j is read as %d, never as another number", (value, number) => {
    expect(checkInput(fields({ value }))).toMatchObject({ ok: true, input: { value: number } });
  });

  it.each(["", "abc", "-1", "-0,5", "1e3", "12,3", "1,2,3", "20000"])(
    "rejects %j and names what to do",
    (value) => {
      const r = checkInput(fields({ value }));
      expect(r.ok).toBe(false);
      expect(!r.ok && r.text).toMatch(/Zahl|Schritten/);
    },
  );

  it("rejects an unknown quality", () => {
    expect(checkInput(fields({ quality: "super" })).ok).toBe(false);
  });

  it("US-WAC-01 an emptied date is refused with a text and is never sent as a missing date (P-10)", () => {
    const r = checkInput(fields({ date: "" }));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.text).toMatch(/Datum/);
  });
});

describe("US-WAC-01 default date in the profile's time zone (NFR-08, US-ACC-02)", () => {
  // 9 November 2026, 23:30 UTC: a different calendar day in UTC-11 (Samoa) and UTC+14 (Kiribati) than at the instant.
  const NOW = new Date("2026-11-09T23:30:00Z");
  const formDate = (iso: string) => {
    const [y, m, d] = iso.split("-");
    return `${d}.${m}.${y}`;
  };
  afterEach(() => {
    setProfileTimeZone(null);
    vi.useRealTimers();
  });

  it("US-WAC-01 the form's date is today in the profile's zone, even when the device's zone has another day", () => {
    const device = deviceTimeZone();
    // A zone whose day differs from the device's exists at every instant: one of the two is a day ahead or behind.
    const profile = ["Pacific/Pago_Pago", "Pacific/Kiritimati"].find(
      (zone) => localToday(NOW, zone) !== localToday(NOW, device),
    );
    expect(profile).toBeDefined();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    setProfileTimeZone(profile ?? null);
    const html = renderToString(<MeasureForm unit="cm" onSend={async () => null} />);
    expect(html).toContain(`value="${formDate(localToday(NOW, profile ?? ""))}"`);
    expect(html).not.toContain(`value="${formDate(localToday(NOW, device))}"`);
  });

  it("US-WAC-01 without a chosen zone the form's date is today in the device's zone", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const html = renderToString(<MeasureForm unit="cm" onSend={async () => null} />);
    expect(html).toContain(`value="${formDate(localToday(NOW, deviceTimeZone()))}"`);
  });
});

describe("US-WAC-01 Ansicht „Messen“", () => {
  // The keeper's today is fixed: the fact line says "am 03.10.2026" beyond 7 days (US-QS-32).
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-15T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("US-QS-32 the fact line reads 'vor 6 Tagen' within 7 days and the value keeps its unit", () => {
    vi.setSystemTime(new Date("2026-10-09T12:00:00Z"));
    const m = measurement();
    const page = render(<MeasurementHeader view={view({ measurements: [m], last: m })} />);
    expect(page).toContain("Letzte Messung");
    expect(page).toContain("12,5\u00a0cm vor 6\u00a0Tagen");
    expect(page).not.toContain("am 03.10.2026");
  });

  it('shows "Was messen?" and the last measurement', () => {
    const m = measurement({ quality: "etiolated" });
    const html = renderToString(
      <Both view={view({ measurements: [m], last: m, lastRating: "etiolated" })} />,
    );
    expect(html).toContain("Was messen?");
    expect(html).toContain("Rosettendurchmesser");
    expect(html).toContain("Miss immer dasselbe Maß an derselben Stelle");
    expect(html).toContain("12,5\u00a0cm am 03.10.2026");
  });

  it("US-WAC-01 · F-0204 Messen reads no rating, growth or trend: those are read on the page Verlauf of the plant", () => {
    const m = measurement({ note: "Blätter wirken blass", quality: "etiolated" });
    const html = renderToString(
      <Both
        view={view({
          measurements: [m, measurement({ id: "m0", date: "2026-01-03" })],
          last: m,
          lastRating: "etiolated",
          growth: { count: 2, ratePerYear: 36.5, trend: null, signal: "etiolated" },
        })}
      />,
    );
    for (const text of [
      "Letzte Qualität",
      "Vergeilt/dünn",
      "Blätter wirken blass",
      "Wachstum",
      "Rate",
      "Trend",
      "cm/Jahr",
    ])
      expect(html, text).not.toContain(text);
  });

  it("US-WAC-01 the fact line shows value and date and the action beside it; the hint stands apart from it", () => {
    const m = measurement();
    const v = view({ measurements: [m], last: m, lastRating: "healthy" });
    const page = renderToString(
      <MeasurementHeader view={v} action={<a href="/x">Verlauf ansehen</a>} />,
    );
    expect(page).toContain("Letzte Messung");
    expect(page).toContain("12,5\u00a0cm am 03.10.2026");
    expect(page).toContain("Verlauf ansehen");
    expect(page).not.toContain("Was messen?");
    expect(renderToString(<MeasureHint view={v} />)).toContain("Was messen?");
  });

  it("US-QS-15 · DS-63 the hint wraps and breaks a long word at 200 % text instead of widening the sheet (360 px, one-screen)", () => {
    const html = renderToString(<MeasureHint view={view()} />);
    expect(html).toMatch(/<dd class="[^"]*\bhyphens-auto\b[^"]*\[overflow-wrap:anywhere\][^"]*"/);
    expect(html).toContain("Rosettendurchmesser");
  });

  it("FR-WAC-05 a cutting is marked as Steckling in the growth view, a plant is not", () => {
    const cutting = renderToString(<Both view={view({ status: "cutting" })} />);
    expect(cutting).toContain("Steckling");
    const plant = renderToString(<Both view={view()} />);
    expect(plant).not.toContain("Steckling");
  });

  it('without measurement: "noch keine Messung", and without species the measure stays "unknown" (P-08)', () => {
    const html = renderToString(<Both view={view({ growthMeasure: null })} />);
    expect(html).toContain("noch keine Messung");
    expect(html).not.toContain("noch keine Bewertung");
    // US-BES-12 (#1005): an unknown growth measure names the next step instead of a guessed "Höhe" (P-09).
    expect(html).toContain("Wähle selbst Höhe, Rosettendurchmesser, Trieblänge oder Blattlänge");
  });

  it("the form has number, date, quality (healthy preset), note and the optional photo (US-WAC-05)", () => {
    const html = renderToString(<MeasureForm unit="cm" onSend={async () => null} />);
    // SG-FORM-01, Q-35: the label names the value, the unit is a suffix in the field, the step only in the error.
    expect(html).toMatch(/>Messwert</);
    expect(html).toMatch(/aria-hidden="true"[^>]*>cm</);
    expect(html).not.toContain("in Schritten von");
    expect(html).toMatch(/<input[^>]*placeholder="TT.MM.JJJJ"[^>]*>/);
    expect(html).toMatch(/<input[^>]*value="\d{2}\.\d{2}\.\d{4}"[^>]*>/);
    expect(html).toMatch(/<option value="healthy" selected/);
    expect(html).toContain("Vergeilt/dünn");
    expect(html).toContain("Notiz (optional)");
    expect(html).toContain("Foto (optional)");
  });

  it("US-WAC-01 a value that is no number is refused with the step in the error text (SG-FORM-01, Q-35)", () => {
    expect(measurementSchema.shape.value.safeParse("abc").error?.issues[0]?.message).toBe(
      "Gib eine Zahl ab 0 an, in Schritten von 0,5, zum Beispiel 12,5.",
    );
  });

  it('US-WAC-02 the quality choice offers healthy (preset) and etiolated/thin with "Wie erkennen?" closed', () => {
    const html = renderToString(
      <MeasureForm unit="cm" signs="Rosette streckt sich." onSend={async () => null} />,
    );
    expect(html).toMatch(/<option value="healthy" selected[^>]*>Gesund<\/option>/);
    expect(html).toMatch(/<option value="etiolated"[^>]*>Vergeilt\/dünn<\/option>/);
    // The summary holds the text and then the decorative chevron icon (US-QS-32 · SG-ICON-01); it stays closed.
    expect(html).toMatch(/<details(?![^>]*\sopen)[^>]*>\s*<summary[^>]*>Wie erkennen\?<svg/);
    expect(html).toContain("Vergeilungsanzeichen dieser Art: Rosette streckt sich.");
  });

  it("US-WAC-02 without etiolation signs (or from an older server) the form shows no disclosure", () => {
    for (const signs of [null, undefined]) {
      const html = renderToString(
        <MeasureForm unit="cm" signs={signs} onSend={async () => null} />,
      );
      expect(html).not.toContain("Wie erkennen?");
    }
  });

  it('the sheet shows "wird geladen" first and offers the way out in its top bar', async () => {
    // The loading status waits for the delay of DS-57 (issue 1726): the request never answers, so the status stays.
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined)),
    );
    mount(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter>
          <MeasurePage
            api="http://api"
            token={async () => "tok"}
            specimen={{ id: "e1", name: "Bogenhanf" }}
            onBack={vi.fn()}
            onDone={vi.fn()}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const sheet = await screen.findByRole("dialog", { name: "Messen" });
    expect(await within(sheet).findByRole("status")).toBeTruthy();
    // The title is "Messen" and the plant name is the line under it (US-QS-32).
    const html = sheet.innerHTML;
    expect(html).toContain("Bogenhanf");
    expect(html).toContain("Messungen werden geladen");
    expect(within(sheet).getByRole("button", { name: "Schließen" })).toBeTruthy();
  });
});
