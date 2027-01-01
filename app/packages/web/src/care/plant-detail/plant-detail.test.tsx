// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GrowthTrend, MeasurementRow, MeasurementView, PhasesRow } from "@pflanzendex/core";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { hasOwnBorder, isPlain, isTinted } from "@/shared/ui/button.roles";
import { LayerScope } from "@/shared/ui/layer-scope";
import { PlantCare } from "./plant-care/plant-care";
import { PlantGrowth } from "./plant-growth/plant-growth";
import { PlantHistory } from "./plant-history/plant-history";

const json = (status: number, body: unknown) => Response.json(body, { status });
const TOKEN = async () => "tok";
const API = "http://api";

const row = (n: number, extra: Partial<MeasurementRow> = {}): MeasurementRow => ({
  id: `m${n}`,
  specimenId: "e1",
  date: `2026-10-${String(n).padStart(2, "0")}`,
  value: 10 + n,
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
  etiolationSigns: null,
  measurements: [],
  last: null,
  lastRating: null,
  growth: { count: 0, ratePerYear: null, trend: null, signal: null },
  ...extra,
});

type Posts = { path: string; body: unknown }[];
function server(routes: Record<string, () => Response>): Posts {
  const posts: Posts = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      if (init?.method === "POST")
        posts.push({ path: u.pathname, body: JSON.parse(String(init.body ?? "{}")) });
      const make = routes[`${init?.method ?? "GET"} ${u.pathname}`];
      return make ? make() : json(404, { error: { code: "input.invalid", text: "x" } });
    }),
  );
  return posts;
}
const Where = () => <span data-testid="address">{useLocation().search}</span>;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

describe("US-QS-23 the growth trend of the overview", () => {
  const growth = (extra: Partial<GrowthTrend>): GrowthTrend => ({
    count: 3,
    ratePerYear: 36.5,
    trend: "stable",
    signal: null,
    ...extra,
  });
  const show = () => render(<PlantGrowth api={API} token={TOKEN} specimenId="e1" />);

  it("US-QS-23 · P-08 shows rate and trend from the own history only, never against a species average", async () => {
    server({ "GET /specimens/e1/measurements": () => json(200, view({ growth: growth({}) })) });
    show();
    expect(await screen.findByText("Wachstum: 36,5 cm/Jahr")).toBeTruthy();
    expect(screen.getByText("Trend: stabil")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Durchschnitt der Art|Artdurchschnitt/);
  });

  it("US-QS-23 etiolated growth is never a success", async () => {
    server({
      "GET /specimens/e1/measurements": () =>
        json(200, view({ growth: growth({ trend: "faster", signal: "etiolated" }) })),
    });
    show();
    expect(await screen.findByText(/trotz Wachstum kein Erfolgssignal/)).toBeTruthy();
  });

  it("US-QS-23 · US-QS-32 · P-08 without a measurement the growth says noch keine Messung and invents no trend", async () => {
    server({ "GET /specimens/e1/measurements": () => json(200, view()) });
    show();
    expect(await screen.findByText("Wachstum: noch keine Messung")).toBeTruthy();
    expect(screen.queryByText(/Trend:/)).toBeNull();
  });

  it("US-QS-32 · Q-34 · F-0208 a growth without a rate reads Wachstum: unbekannt with the reason line, never cm/Jahr", async () => {
    server({
      "GET /specimens/e1/measurements": () =>
        json(200, view({ growth: growth({ count: 3, ratePerYear: null, trend: null }) })),
    });
    show();
    expect(await screen.findByText("Wachstum: unbekannt")).toBeTruthy();
    expect(screen.getByText("ab 90 Tagen zwischen zwei Messungen")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/cm\/Jahr|Trend:/);
  });

  it("US-QS-23 · #2200 the trend takes a line of its own: no ' · ' joins it to the growth", async () => {
    server({ "GET /specimens/e1/measurements": () => json(200, view({ growth: growth({}) })) });
    show();
    const trend = await screen.findByText("Trend: stabil");
    expect(trend.textContent).toBe("Trend: stabil");
    expect(trend.className.split(" ")).toContain("basis-full");
    expect(trend.closest("p")?.textContent).not.toContain("·");
  });

  it("US-QS-23 · P-10 a failed load says so and offers a retry", async () => {
    server({});
    show();
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });
});

/** The text lines of an entry of "Verlauf", as a keeper reads them. */
const linesOf = (entry: Element): string[] =>
  Array.from(entry.querySelectorAll("p"), (line) => plain(line.textContent));

describe("US-QS-23 Verlauf", () => {
  const measurements = [7, 6, 5, 4, 3, 2, 1].map((n) => row(n));
  // `inLayer`: the history in a sheet or a dialog is one scrolling list as on a page (US-QS-15, SG-LIST-01, issue 2418).
  const show = (onMeasure?: () => void, inLayer = false) =>
    render(
      <MemoryRouter>
        <LayerScope.Provider value={inLayer}>
          <PlantHistory
            api={API}
            token={TOKEN}
            specimenId="e1"
            {...(onMeasure ? { onMeasure } : {})}
          />
        </LayerScope.Provider>
        <Where />
      </MemoryRouter>,
    );

  it("US-QS-15 · SG-LIST-01 on a page the measurements are one scrolling list, newest first, with no pages and no position in the address", async () => {
    setViewportWidth(1024);
    server({ "GET /specimens/e1/measurements": () => json(200, view({ measurements })) });
    show();
    const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
    expect(within(list).getAllByRole("row")).toHaveLength(7);
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Zurück|Weiter)$/ })).toBeNull();
    expect(screen.getByTestId("address").textContent).toBe("");
  });

  it("US-QS-23 · SG-SHAPE-03 the measurements are rows of one group with a hairline, not a card each", async () => {
    server({ "GET /specimens/e1/measurements": () => json(200, view({ measurements })) });
    show();
    const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
    expect(list.className).toContain("[&>li+li]:before:inset-x-4");
    expect(list.innerHTML).not.toContain("border-border");
  });

  it("US-QS-23 · US-QS-15 in a layer the measurements are one scrolling list too, newest first, with no pages and no position in the address (issue 2418)", async () => {
    setViewportWidth(1024);
    server({ "GET /specimens/e1/measurements": () => json(200, view({ measurements })) });
    show(undefined, true);
    const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
    expect(within(list).getAllByRole("row")).toHaveLength(7);
    expect(within(list).getAllByRole("row").slice(0, 4).map(linesOf)).toEqual([
      ["17 cm", "07.10.2026", "Gesund"],
      ["16 cm", "06.10.2026", "Gesund"],
      ["15 cm", "05.10.2026", "Gesund"],
      ["14 cm", "04.10.2026", "Gesund"],
    ]);
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Zurück|Weiter)$/ })).toBeNull();
    expect(screen.getByTestId("address").textContent).toBe("");
  });

  it("US-QS-23 · #2200 an entry is titled by its value alone, its date and its quality each on a line of its own, with no ' · '", async () => {
    server({ "GET /specimens/e1/measurements": () => json(200, view({ measurements })) });
    show();
    const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
    const first = within(list).getAllByRole("row")[0] as HTMLElement;
    expect(linesOf(first)).toEqual(["17 cm", "07.10.2026", "Gesund"]);
    expect(first.querySelector("p")?.className.split(" ")).toContain("font-semibold");
    expect(first.textContent).not.toContain("·");
  });

  it("US-QS-23 the photos of the measurements are fetched privately and shown in the page", async () => {
    server({
      "GET /specimens/e1/measurements": () =>
        json(200, view({ measurements: [row(2, { photo: "p.webp" }), row(1)] })),
      "GET /specimens/e1/measurements/m2/photo": () => new Response(new Uint8Array([1])),
    });
    URL.createObjectURL = vi.fn(() => "blob:m2");
    show();
    expect(
      await screen.findByRole("img", { name: "Foto der Messung vom 02.10.2026" }),
    ).toBeTruthy();
  });

  it("US-QS-23 · P-09 without a measurement the tab names the next step", async () => {
    server({ "GET /specimens/e1/measurements": () => json(200, view()) });
    const onMeasure = vi.fn();
    show(onMeasure);
    await userEvent.click(await screen.findByRole("button", { name: "Messung erfassen" }));
    expect(onMeasure).toHaveBeenCalledOnce();
  });

  it("US-QS-23 · P-10 a failed load says so and offers a retry", async () => {
    server({});
    show();
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });
});

describe("US-QS-14 issue 1697 · the history of a plant while it loads (DS-52)", () => {
  it("US-QS-14 issue 1697 · shows its entry rows as a skeleton at once, never a loading text of its own", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => new Promise<Response>(() => {})),
    );
    const { container } = render(
      <MemoryRouter>
        <PlantHistory api={API} token={TOKEN} specimenId="e1" />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toBe("Verlauf wird geladen …");
    const rows = container.querySelectorAll("li");
    expect(rows).toHaveLength(2);
    for (const entry of rows)
      expect(entry.querySelectorAll("[data-skeleton-line]")).toHaveLength(3);
    expect(container.querySelectorAll("p")).toHaveLength(0);
  });
});

describe("US-QS-23 Pflege", () => {
  const open = (id: string, specimenId: string, reason: string) => ({
    id,
    specimenId,
    specimenName: specimenId === "e1" ? "Aloe" : "Ficus",
    reason,
    agent: null,
    dueAt: "2026-10-30",
    status: { kind: "soon", days: 1, text: "in 1 Tag" },
  });
  const phase: PhasesRow = {
    specimenId: "e1",
    name: "Aloe",
    marker: null,
    speciesName: "Aloe",
    speciesId: "a1",
    phase: "dormancy",
    locationId: "s1",
    targetLocationId: "s2",
    nextChange: null,
    photo: null,
  };
  const base = {
    "GET /treatments": () =>
      json(200, { treatments: [open("t1", "e1", "Neem"), open("t2", "e2", "Schmierseife")] }),
    "GET /treatments/history": () =>
      json(200, {
        treatments: [
          {
            id: "t0",
            specimenId: "e1",
            reason: "Wollläuse",
            agent: null,
            dueAt: "2026-09-01",
            done: true,
            doneAt: "2026-09-02",
            courseId: null,
          },
        ],
      }),
    "GET /care-phases": () => json(200, { phases: [] }),
    "GET /locations": () =>
      json(200, {
        locations: [
          { id: "s1", name: "Fensterbank", lightZoneId: null, kind: "room" },
          { id: "s2", name: "Regal", lightZoneId: null, kind: "room" },
        ],
      }),
  };
  const show = () =>
    render(
      <MemoryRouter>
        <PlantCare api={API} token={TOKEN} specimen={{ id: "e1", name: "Aloe" }} />
        <Where />
      </MemoryRouter>,
    );

  it("US-QS-23 lists the open treatments of this plant only, the done ones as history", async () => {
    server(base);
    show();
    const open = await screen.findByRole("grid", { name: "Offene Behandlungen" });
    expect(within(open).getAllByRole("row")).toHaveLength(1);
    expect(within(open).getByText("Neem")).toBeTruthy();
    expect(screen.queryByText("Schmierseife")).toBeNull();
    const history = await screen.findByRole("grid", { name: "Erledigte Behandlungen" });
    expect(plain(within(history).getByRole("row").textContent)).toBe(
      "Wollläuse · erledigt am 02.09.2026",
    );
  });

  it("US-QS-14 · DS-52 the open and done treatments hold one line each while they load, at once", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => new Promise<Response>(() => {})),
    );
    show();
    const treatments = screen.getByRole("heading", { name: "Behandlungen" }).closest("section");
    expect(treatments?.querySelectorAll("[data-skeleton-line]")).toHaveLength(2);
  });

  it("US-QS-23 · US-QS-32 SG-TYPE-02 (#1868) a plant without an open treatment says so in body text", async () => {
    server({ ...base, "GET /treatments": () => json(200, { treatments: [] }) });
    show();
    const sentence = await screen.findByText("Keine offene Behandlung.");
    expect(sentence.className.split(" ")).toContain("text-base");
  });

  it("US-QS-15 SG-TYPE-05 at 360 px an open treatment and a done one break only between their parts (issue 2675)", async () => {
    setViewportWidth(360);
    server(base);
    show();
    const open = await screen.findByRole("grid", { name: "Offene Behandlungen" });
    // "Neem" stays with its dot; the status is the second part (the due date is its own block below).
    const status = within(open).getByText("Neem").closest("[data-meta-part]")
      ?.parentElement as HTMLElement;
    expectWholeParts(status, ["Neem ·", "in 1 Tag"]);
    const history = await screen.findByRole("grid", { name: "Erledigte Behandlungen" });
    const done = within(history).getByRole("row");
    expectWholeParts(
      done,
      ["Wollläuse ·", "erledigt am 02.09.2026"],
      "Wollläuse · erledigt am 02.09.2026",
    );
  });

  it("US-QS-32 · US-QS-23 · US-QS-18 the round check ticks the treatment off through the existing operation and says so", async () => {
    const posts = server({
      ...base,
      "POST /treatments/t1/complete": () =>
        json(200, { treatment: { ...open("t1", "e1", "Neem"), done: true, doneAt: "2026-10-29" } }),
    });
    show();
    const tick = await screen.findByRole("button", { name: "Neem bei Aloe als erledigt abhaken" });
    expect(tick.textContent).toBe("");
    await userEvent.click(tick);
    expect((await screen.findByRole("status")).textContent).toContain("als erledigt eingetragen");
    expect(posts.map((p) => p.path)).toContain("/treatments/t1/complete");
  });

  it("US-QS-23 Behandlung planen opens the form with this plant ticked and plans through the existing operation", async () => {
    const posts = server({
      ...base,
      "POST /treatments": () => json(201, { treatments: [{ ...open("t3", "e1", "Neem") }] }),
    });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Behandlung planen" }));
    expect((screen.getByRole("checkbox", { name: "Aloe" }) as HTMLInputElement).checked).toBe(true);
    await userEvent.type(screen.getByLabelText("Grund"), "Neem");
    await userEvent.click(screen.getByRole("button", { name: "Behandlung sichern" }));
    await vi.waitFor(() => expect(posts.some((p) => p.path === "/treatments")).toBe(true));
    expect(posts.find((p) => p.path === "/treatments")?.body).toMatchObject({
      specimenIds: ["e1"],
      reason: "Neem",
    });
  });

  it("US-QS-32 · SG-BTN-01 Behandlung planen is tinted; while the form is open the same button reads 'Planen abbrechen' and is plain", async () => {
    server(base);
    show();
    const plan = await screen.findByRole("button", { name: "Behandlung planen" });
    expect(isTinted(plan)).toBe(true);
    expect(hasOwnBorder(plan)).toBe(false);
    await userEvent.click(plan);
    const cancel = screen.getByRole("button", { name: "Planen abbrechen" });
    expect(isPlain(cancel)).toBe(true);
    expect(hasOwnBorder(cancel)).toBe(false);
  });

  it("US-QS-32 · #1968 F-0197 · SG-HEAD-03 'Behandlungen' and 'Pflegephase' are visible 16 px semibold headings of two sections, not hidden h3", async () => {
    server({ ...base, "GET /care-phases": () => json(200, { phases: [phase] }) });
    show();
    await screen.findByRole("grid", { name: "Offene Behandlungen" });
    for (const name of ["Behandlungen", "Pflegephase"]) {
      const heading = screen.getByRole("heading", { name });
      expect(heading.tagName).toBe("H2");
      expect(heading.className).not.toContain("sr-only");
      expect(heading.className.split(" ")).toEqual(
        expect.arrayContaining(["text-base", "font-semibold"]),
      );
    }
  });

  it("US-QS-32 · #1968 F-0197 the phase is ONE flat row: the phase as its title, 'Wachstumsphase ab …' as its meta, no card, no plant name", async () => {
    server({
      ...base,
      "GET /care-phases": () =>
        json(200, {
          phases: [
            {
              ...phase,
              targetLocationId: "s1",
              nextChange: { date: "2027-03-01", phase: "growth", days: 120 },
            },
          ],
        }),
    });
    show();
    const title = await screen.findByText("Ruhephase");
    const row = title.closest("li") as HTMLElement;
    expect(plain(row.textContent)).toBe("Ruhephase Wachstumsphase ab 01.03.2027");
    // In its target place the row has no second line, and neither the plant's name nor "Soll-Standort" shows.
    expect(row.textContent).not.toMatch(/Aloe|Soll-Standort|Standort/);
    // A flat row of a group, not the framed card of the grouping (CARD_CLASSES) and no heading of its own.
    expect(row.closest("[class*='border-border']")).toBeNull();
    expect(row.querySelector("h3")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Aloe" })).toBeNull();
    expect(screen.queryByText(/Pflegephase heute/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Umstellen/ })).toBeNull();
  });

  it("US-QS-32 · #1968 F-0197 · Q-36 away from its target the row gets a second line in amber, 'Soll-Standort: Regal', and the action Umstellen", async () => {
    server({ ...base, "GET /care-phases": () => json(200, { phases: [phase] }) });
    show();
    const line = await screen.findByText("Soll-Standort: Regal");
    expect(line.className).toContain("bg-warning");
    expect(line.closest("li")?.textContent).toContain("Ruhephase");
    expect(isTinted(screen.getByRole("button", { name: "Umstellen: Aloe" }))).toBe(true);
  });

  it("US-QS-32 · #1968 · Q-82 a plant without a location and without a target says so neutrally and offers 'Standort setzen', no amber", async () => {
    server({
      ...base,
      "GET /care-phases": () =>
        json(200, { phases: [{ ...phase, locationId: null, targetLocationId: null }] }),
    });
    show();
    const line = await screen.findByText("Kein Standort");
    expect(line.className).not.toContain("bg-warning");
    expect(screen.getByRole("button", { name: "Standort setzen: Aloe" })).toBeTruthy();
  });

  it("US-QS-32 · #1968 M2 · FR-PHA-04 a cutting has no section Pflegephase: no heading, no 'Ruhephase eintragen', and no phase is asked for", async () => {
    const posts = server(base);
    render(
      <MemoryRouter>
        <PlantCare api={API} token={TOKEN} specimen={{ id: "e1", name: "Aloe" }} phase={false} />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Behandlungen" })).toBeTruthy();
    await screen.findByRole("grid", { name: "Offene Behandlungen" });
    expect(screen.queryByRole("heading", { name: "Pflegephase" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ruhephase eintragen" })).toBeNull();
    const asked = vi.mocked(fetch).mock.calls.map(([url]) => new URL(String(url)).pathname);
    expect(asked).not.toContain("/care-phases");
    expect(posts).toEqual([]);
  });

  it("US-QS-23 · P-08 a plant without a care phase says unbekannt and where to enter it", async () => {
    server(base);
    show();
    expect(await screen.findByText(/Pflegephase: unbekannt/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Pflegephase" })).toBeTruthy();
  });

  it("US-QS-32 'Ruhephase eintragen' pushes the care profile page of the plant, the one the Pflegeprofil part opens", async () => {
    server(base);
    show();
    await userEvent.click(await screen.findByRole("link", { name: "Ruhephase eintragen" }));
    expect(screen.getByTestId("address").textContent).toBe("?page=care-profile");
  });

  it("US-QS-23 the care phase shows with Umstellen, which confirms through the existing operation", async () => {
    const posts = server({
      ...base,
      "GET /care-phases": () => json(200, { phases: [phase] }),
      "POST /care-phases/confirm": () => json(200, { specimens: [] }),
    });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Umstellen: Aloe" }));
    await vi.waitFor(() => expect(posts.some((p) => p.path === "/care-phases/confirm")).toBe(true));
    expect(posts.find((p) => p.path === "/care-phases/confirm")?.body).toMatchObject({
      specimenIds: ["e1"],
    });
  });

  it("US-QS-23 · P-10 a failed part says so with a retry and does not hide the others", async () => {
    server({
      ...base,
      "GET /treatments": () => json(500, { error: { code: "server.error", text: "x" } }),
    });
    show();
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(await screen.findByText(/Wollläuse/)).toBeTruthy();
  });
});
