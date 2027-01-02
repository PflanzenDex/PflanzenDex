// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import type { CareProfileEntry, Layered } from "@pflanzendex/core";
import { CareProfileSection } from "../care-profile-page/care-profile-page";
import { loadCareProfiles, saveCareProfile } from "./care-profile-api";
import { SETTLE_MS } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/use-scroll-overflow";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const none = <T,>(): Layered<T> => ({
  catalog: null,
  own: null,
  effective: null,
  source: "unknown",
});
const living = { id: "l1", name: "Wohnzimmer", lightZoneId: "z2", kind: "indoor" };
const hall = { id: "l2", name: "Kühler Flur", lightZoneId: null, kind: "indoor" };
const zones = [
  { id: "z1", name: "Zone 1", luxCeiling: 5000, ppfd: null, sortOrder: 0, daylight: false },
  { id: "z2", name: "Zone 2", luxCeiling: 15000, ppfd: null, sortOrder: 1, daylight: false },
  { id: "z3", name: "Zone 3", luxCeiling: 30000, ppfd: null, sortOrder: 2, daylight: false },
];

/** An entry as the API delivers it: the catalog says Zone 3 and 01.11. to 15.03., I deviate in nothing yet. */
const entry = (
  extra: Partial<CareProfileEntry["profile"]> = {},
  deviates = false,
): CareProfileEntry => ({
  speciesId: "s1",
  speciesName: "Bogenhanf",
  speciesLatinName: "Dracaena trifasciata",
  speciesGermanName: "Bogenhanf",
  activeSpecimens: 2,
  wateringHint: "Alle zwei Wochen gießen",
  deviates,
  lightNeedUnknown: false,
  mergedInto: null,
  notice: null,
  profile: {
    growthLocation: none(),
    dormancyLocation: none(),
    lightZone: { catalog: "z3", own: null, effective: "z3", source: "catalog" },
    dormancy: {
      catalog: { from: "11-01", until: "03-15" },
      own: null,
      effective: { from: "11-01", until: "03-15" },
      source: "catalog",
    },
    wateringGrowthDays: none(),
    wateringDormancyDays: none(),
    ownHints: none(),
    ...extra,
  },
});

/** Fake server: reads the view, locations and zones; `PUT /care-profiles/<id>` is answered by `save`. */
function fakeServer(state: {
  entries: CareProfileEntry[];
  locations?: unknown[];
  save?: (body: Record<string, unknown>) => Promise<Response>;
}) {
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (path === "/care-profiles") return response(200, { entries: state.entries });
    if (path === "/locations")
      return response(200, { locations: state.locations ?? [living, hall] });
    if (path === "/light-zones") return response(200, { zones });
    if (init?.method === "PUT" && path.startsWith("/care-profiles/"))
      return (state.save ?? (() => response(200, {})))(JSON.parse(String(init.body)));
    return response(404, {});
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}
const puts = (fetchFn: ReturnType<typeof fakeServer>) =>
  fetchFn.mock.calls.filter(([, init]) => init?.method === "PUT");
const sent = (fetchFn: ReturnType<typeof fakeServer>) =>
  puts(fetchFn).map(([, init]) => JSON.parse(String(init?.body)) as unknown);
const withRouter = (ui: ReactNode, at = "/") => (
  <MemoryRouter initialEntries={[at]}>{ui}</MemoryRouter>
);
const open = (at = "/") =>
  render(withRouter(<CareProfileSection api="http://api" token={token} speciesId="s1" />, at));
/** What a save or a reset says. */
const SAVED = /Pflegeprofil für|gilt wieder nach Katalog/;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-BES-09 client of the care profile API", () => {
  it("US-BES-09 loads the view of the account", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, { entries: [entry()] }));
    const r = await loadCareProfiles("http://api", "tok", fetchFn);
    expect(r).toMatchObject({ ok: true, value: [{ speciesName: "Bogenhanf" }] });
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe("http://api/care-profiles");
  });

  it("US-BES-09 puts the changes with a fresh repeat-guard key; null is sent as null", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, { speciesId: "s 1" }));
    await saveCareProfile(
      "http://api",
      "tok",
      { speciesId: "s 1", changes: { growthLocationId: null, wateringGrowthDays: 7 } },
      { fetchFn: fetchFn, key: "test-key" },
    );
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toBe("http://api/care-profiles/s%201");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({
      growthLocationId: null,
      wateringGrowthDays: 7,
    });
    expect((init?.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
  });

  it("US-BES-09 an error of the API stays an error with code", async () => {
    const error = { code: "location.not_found", text: "Diesen Standort gibt es nicht." };
    const fetchFn = vi.fn<typeof fetch>(async () => response(404, { error }));
    expect(
      await saveCareProfile(
        "http://api",
        "tok",
        { speciesId: "s1", changes: {} },
        { fetchFn: fetchFn, key: "test-key" },
      ),
    ).toMatchObject({ ok: false, error: { code: "location.not_found" } });
  });
});

describe("US-BES-09 the care profile page shows the catalog value and my deviation side by side", () => {
  beforeEach(() => setViewportWidth(1024));
  afterEach(() => setViewportWidth(360));

  it("US-LIC-01 · P-09 an unknown lux need names Lichtbedarf eintragen, which moves the focus to the zone choice", async () => {
    fakeServer({ entries: [{ ...entry({ lightZone: none() }), lightNeedUnknown: true }] });
    open();
    await screen.findByRole("heading", { name: "Bogenhanf" });
    await userEvent.click(
      await screen.findByRole("button", { name: "Lichtbedarf eintragen für „Bogenhanf“" }),
    );
    expect(document.activeElement).toBe(screen.getByLabelText("Lichtzone für „Bogenhanf“"));
  });

  it("US-LIC-05 · F-0131 the link 'Lichtbedarf eintragen' of another view lands on the zone choice: it has the focus at once", async () => {
    fakeServer({ entries: [{ ...entry({ lightZone: none() }), lightNeedUnknown: true }] });
    open("/collection/species/s1?page=care-profile&field=lichtbedarf");
    const zoneChoice = await screen.findByLabelText("Lichtzone für „Bogenhanf“");
    expect(document.activeElement).toBe(zoneChoice);
  });

  it("US-LIC-05 without the landing in the address the focus stays where it is, also for an unknown light need", async () => {
    fakeServer({ entries: [{ ...entry({ lightZone: none() }), lightNeedUnknown: true }] });
    open("/collection/species/s1?page=care-profile");
    const zoneChoice = await screen.findByLabelText("Lichtzone für „Bogenhanf“");
    expect(document.activeElement).not.toBe(zoneChoice);
  });

  it("US-BES-09 shows per species the catalog values and what I can deviate in, and says it is private", async () => {
    fakeServer({ entries: [entry()] });
    open();
    expect(await screen.findByRole("heading", { name: "Bogenhanf" })).toBeTruthy();
    expect(screen.getByText(/2 aktive Pflanzen/)).toBeTruthy();
    expect(screen.getAllByText("Katalog: unbekannt").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Katalog: Zone 3")).toBeTruthy();
    expect(screen.getByText("Katalog: 01.11. bis 15.03.")).toBeTruthy();
    expect(screen.getByText(/Hinweis der Art: Alle zwei Wochen gießen/)).toBeTruthy();
  });

  it("US-QS-32 · SG-TYPE-08 a card is titled by the German name, with the scientific name in italics on its meta line", async () => {
    fakeServer({ entries: [entry()] });
    open();
    const title = await screen.findByRole("heading", { name: "Bogenhanf" });
    expect(screen.getByText("Dracaena trifasciata").tagName).toBe("I");
    expect(title.parentElement?.textContent?.replaceAll("\u00a0", " ")).toContain(
      "Dracaena trifasciata · 2 aktive Pflanzen",
    );
  });

  it("US-BES-09 · US-QS-15 · issue 1182 the profiles take two columns by the width of their container, not of the window", async () => {
    fakeServer({ entries: [entry()] });
    open();
    const card = await screen.findByRole("heading", { name: "Bogenhanf" });
    const list = card.closest("ul") as HTMLElement;
    // In the 384 px pane of the species profile the container is narrow, so one column; the page keeps two.
    expect(list.className).toContain("@2xl:grid-cols-2");
    expect(list.className).not.toContain("lg:grid-cols-2");
    expect(list.parentElement?.className).toContain("@container");
  });

  it("US-BES-09 shows my deviation where there is one and marks it as mine", async () => {
    fakeServer({
      entries: [
        entry(
          {
            lightZone: { catalog: "z3", own: "z2", effective: "z2", source: "profile" },
            growthLocation: { catalog: null, own: "l1", effective: "l1", source: "profile" },
          },
          true,
        ),
      ],
    });
    open();
    const growth = (await screen.findByLabelText(
      "Soll-Standort Wachstumsphase für „Bogenhanf“",
    )) as HTMLSelectElement;
    expect(growth.value).toBe("l1");
    const zone = (await screen.findByLabelText("Lichtzone für „Bogenhanf“")) as HTMLSelectElement;
    expect(zone.value).toBe("z2");
    expect(screen.getByText("Meine Abweichung gilt")).toBeTruthy();
  });

  it("US-BES-09 the target location is selected from my locations, never typed (FR-PHA-03)", async () => {
    fakeServer({ entries: [entry()] });
    open();
    const select = await screen.findByLabelText("Soll-Standort Ruhephase für „Bogenhanf“");
    expect(
      within(select)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Katalog gilt", "Wohnzimmer", "Kühler Flur"]);
    const lightZone = screen.getByLabelText("Lichtzone für „Bogenhanf“");
    expect(
      within(lightZone)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Katalog gilt", "Zone 1", "Zone 2", "Zone 3"]);
    expect(screen.queryByRole("textbox", { name: /Standort/ })).toBeNull();
  });

  it("US-BES-09 without any location the page says to create one first (P-09)", async () => {
    fakeServer({ entries: [entry()], locations: [] });
    open();
    expect(
      await screen.findByText(
        /Lege zuerst in der Sammlung unter „Standorte verwalten“ einen Standort an/,
      ),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Soll-Standort Wachstumsphase für „Bogenhanf“")).toBeNull();
  });

  it("US-BES-09 without a species in the collection the page says what to do next (P-09)", async () => {
    fakeServer({ entries: [] });
    open();
    expect(await screen.findByText(/Du hast noch keine Pflanze dieser Art/)).toBeTruthy();
  });

  it("US-BES-09 without sign-in nothing is requested and the user is asked to sign in", async () => {
    const fetchFn = fakeServer({ entries: [entry()] });
    render(
      withRouter(
        <CareProfileSection api="http://api" token={async () => undefined} speciesId="s1" />,
      ),
    );
    expect(await screen.findByText(/Melde dich neu an/)).toBeTruthy();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("US-BES-09 · US-QS-15 the care form is a form and no list", () => {
  it("US-BES-09 · US-QS-15 · SG-LIST-01 a form longer than the screen ends with its fields: no 'Das waren alle n', no grid", async () => {
    // jsdom has no layout: every box ends far below the screen, so a list would be longer than it.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly callback: () => void) {}
        observe() {
          this.callback();
        }
        unobserve() {}
        disconnect() {}
      },
    );
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      top: 0,
      bottom: 5000,
    } as DOMRect);
    fakeServer({ entries: [entry()] });
    open();
    expect(await screen.findByLabelText("Lichtzone für „Bogenhanf“")).toBeTruthy();
    // The measure of a list settles before an end marker shows (SG-STATE-02).
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS + 60));
    });
    expect(screen.queryByText(/^Das waren alle/)).toBeNull();
    expect(screen.queryByRole("grid")).toBeNull();
    vi.restoreAllMocks();
  });
});

describe("US-QS-14 · DS-52 the sheet of the care profile keeps its height while it loads", () => {
  it("US-QS-14 the skeleton stands at once, with no frame without it (DS-57: a sheet is opened on purpose)", () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
    open();
    expect(screen.getByRole("status").textContent).toContain("Pflegeprofil wird geladen");
  });
});

describe("US-BES-09 change my deviation", () => {
  beforeEach(() => setViewportWidth(1024));
  afterEach(() => setViewportWidth(360));

  it("US-BES-09 choosing a location and saving sends only the changed field and says what changed", async () => {
    const state = {
      entries: [entry()],
      save: async () => {
        state.entries = [
          entry(
            { growthLocation: { catalog: null, own: "l1", effective: "l1", source: "profile" } },
            true,
          ),
        ];
        return response(200, { speciesId: "s1" });
      },
    };
    const fetchFn = fakeServer(state);
    open();
    const save = await screen.findByRole("button", { name: "Sichern: Bogenhanf" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    await userEvent.selectOptions(
      screen.getByLabelText("Soll-Standort Wachstumsphase für „Bogenhanf“"),
      "l1",
    );
    await userEvent.click(save);
    expect((await screen.findByText(SAVED)).textContent).toContain(
      "Pflegeprofil für „Bogenhanf“ gesichert.",
    );
    expect(sent(fetchFn)).toEqual([{ growthLocationId: "l1" }]);
    expect(String(puts(fetchFn)[0]?.[0])).toBe("http://api/care-profiles/s1");
    expect(
      (
        (await screen.findByLabelText(
          "Soll-Standort Wachstumsphase für „Bogenhanf“",
        )) as HTMLSelectElement
      ).value,
    ).toBe("l1");
  });

  it("US-BES-09 watering intervals and own hints are sent as numbers and text", async () => {
    const fetchFn = fakeServer({ entries: [entry()] });
    open();
    const interval = await screen.findByLabelText("Gießintervall Wachstumsphase für „Bogenhanf“");
    // SG-FORM-01: the unit stands as a suffix inside the field, not in the label.
    expect(interval.parentElement?.textContent).toBe("Tage");
    await userEvent.type(interval, "7");
    await userEvent.type(
      screen.getByLabelText("Eigene Hinweise für „Bogenhanf“"),
      "Im Winter trocken",
    );
    await userEvent.click(screen.getByRole("button", { name: "Sichern: Bogenhanf" }));
    await screen.findByText(SAVED);
    expect(sent(fetchFn)).toEqual([{ wateringGrowthDays: 7, ownHints: "Im Winter trocken" }]);
  });

  it("US-BES-09 dormancy from/until is chosen as month and day and sent as a pair MM-DD", async () => {
    const fetchFn = fakeServer({ entries: [entry()] });
    open();
    await userEvent.selectOptions(
      await screen.findByLabelText("Ruhephase von (Monat) für „Bogenhanf“"),
      "10",
    );
    await userEvent.selectOptions(
      screen.getByLabelText("Ruhephase von (Tag) für „Bogenhanf“"),
      "15",
    );
    await userEvent.selectOptions(
      screen.getByLabelText("Ruhephase bis (Monat) für „Bogenhanf“"),
      "2",
    );
    await userEvent.selectOptions(
      screen.getByLabelText("Ruhephase bis (Tag) für „Bogenhanf“"),
      "28",
    );
    await userEvent.click(screen.getByRole("button", { name: "Sichern: Bogenhanf" }));
    await screen.findByText(SAVED);
    expect(sent(fetchFn)).toEqual([{ dormancyFrom: "10-15", dormancyUntil: "02-28" }]);
  });

  it("US-QS-32 the rest period is one group Ruhephase with two pickers, von and bis (SG-CTRL-03)", async () => {
    fakeServer({ entries: [entry()] });
    open();
    const rest = await screen.findByRole("group", { name: "Ruhephase" });
    expect(within(rest).getByRole("group", { name: "von" })).toBeTruthy();
    expect(within(rest).getByRole("group", { name: "bis" })).toBeTruthy();
  });

  it("US-QS-32 February offers 29 days and April 30; a day past the end of a shorter month moves to its last day", async () => {
    fakeServer({ entries: [entry()] });
    open();
    const month = await screen.findByLabelText("Ruhephase von (Monat) für „Bogenhanf“");
    const day = screen.getByLabelText("Ruhephase von (Tag) für „Bogenhanf“") as HTMLSelectElement;
    await userEvent.selectOptions(day, "31");
    expect(within(day).getAllByRole("option")).toHaveLength(32);
    await userEvent.selectOptions(month, "2");
    expect(within(day).getAllByRole("option")).toHaveLength(30);
    expect(day.value).toBe("29");
    await userEvent.selectOptions(month, "4");
    expect(within(day).getAllByRole("option")).toHaveLength(31);
    expect(day.value).toBe("29");
  });

  it("US-QS-32 no visible label of the care profile repeats the species; the accessible names keep it", async () => {
    fakeServer({ entries: [entry()] });
    open();
    await screen.findByRole("group", { name: "Ruhephase" });
    const visible = Array.from(document.querySelectorAll("label, legend")).map(
      (el) => el.textContent ?? "",
    );
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.filter((text) => text.includes("für „"))).toEqual([]);
    expect(screen.getByLabelText("Ruhephase bis (Monat) für „Bogenhanf“")).toBeTruthy();
  });

  it("US-BES-09 half a dormancy period is not sent: the page says what is missing", async () => {
    const fetchFn = fakeServer({ entries: [entry()] });
    open();
    await userEvent.selectOptions(
      await screen.findByLabelText("Ruhephase von (Monat) für „Bogenhanf“"),
      "10",
    );
    await userEvent.click(screen.getByRole("button", { name: "Sichern: Bogenhanf" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Gib Beginn und Ende der Ruhephase vollständig an",
    );
    expect(puts(fetchFn)).toHaveLength(0);
  });

  it("US-BES-09 'Auf Katalog zurücksetzen' per field sends null for exactly that field", async () => {
    const own = entry(
      {
        lightZone: { catalog: "z3", own: "z2", effective: "z2", source: "profile" },
        wateringGrowthDays: { catalog: null, own: 7, effective: 7, source: "profile" },
      },
      true,
    );
    const fetchFn = fakeServer({ entries: [own] });
    open();
    const reset = await screen.findByRole("button", {
      name: "Auf Katalog zurücksetzen: Lichtzone (Bogenhanf)",
    });
    await userEvent.click(reset);
    expect((await screen.findByText(SAVED)).textContent).toContain(
      "„Lichtzone“ für „Bogenhanf“ gilt wieder nach Katalog.",
    );
    expect(sent(fetchFn)).toEqual([{ lightZoneId: null }]);
  });

  it("US-QS-32 · F-0225 · SG-BTN-05 a field without an own value renders no reset at all, not a disabled one", async () => {
    fakeServer({ entries: [entry()] });
    open();
    await screen.findByLabelText("Lichtzone für „Bogenhanf“");
    expect(screen.queryAllByRole("button", { name: /Auf Katalog zurücksetzen/ })).toEqual([]);
    expect(screen.queryByText("Auf Katalog zurücksetzen")).toBeNull();
  });

  it("US-QS-32 · F-0225 a field with an own value has one plain reset, and only that field", async () => {
    const own = entry(
      { lightZone: { catalog: "z3", own: "z2", effective: "z2", source: "profile" } },
      true,
    );
    fakeServer({ entries: [own] });
    open();
    const resets = await screen.findAllByRole("button", { name: /Auf Katalog zurücksetzen/ });
    expect(resets.map((r) => r.getAttribute("aria-label"))).toEqual([
      "Auf Katalog zurücksetzen: Lichtzone (Bogenhanf)",
    ]);
    expect((resets[0] as HTMLButtonElement).disabled).toBe(false);
  });

  it("US-QS-32 · F-0225 · SG-FORM-01 the label stands first, then the field, then the catalog value as hint, then the reset", async () => {
    const own = entry(
      { lightZone: { catalog: "z3", own: "z2", effective: "z2", source: "profile" } },
      true,
    );
    fakeServer({ entries: [own] });
    open();
    const reset = await screen.findByRole("button", { name: /Auf Katalog zurücksetzen/ });
    const select = screen.getByLabelText("Lichtzone für „Bogenhanf“");
    const label = screen.getByText("Lichtzone", { selector: "label" });
    const hint = screen.getByText("Katalog: Zone 3");
    const follows = (a: Element, b: Element) =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(follows(label, select)).toBe(true);
    expect(follows(select, hint)).toBe(true);
    expect(follows(hint, reset)).toBe(true);
    // The reset belongs to the field it stands under: both are in the same row.
    expect(reset.closest("[data-profile-field]")).toBe(select.closest("[data-profile-field]"));
  });

  it("US-QS-32 · F-0225 the catalog value of an unknown field reads 'Katalog: unbekannt' on every page, never 'Katalog: keine'", async () => {
    fakeServer({ entries: [entry()] });
    open();
    await screen.findByLabelText("Eigene Hinweise für „Bogenhanf“");
    expect(screen.queryByText("Katalog: keine")).toBeNull();
    // Both target locations, both watering intervals and the own hints.
    expect(screen.getAllByText("Katalog: unbekannt")).toHaveLength(5);
  });

  it("US-BES-09 resetting the dormancy period resets from and until together", async () => {
    const own = entry(
      {
        dormancy: {
          catalog: { from: "11-01", until: "03-15" },
          own: { from: "10-15", until: "02-28" },
          effective: { from: "10-15", until: "02-28" },
          source: "profile",
        },
      },
      true,
    );
    const fetchFn = fakeServer({ entries: [own] });
    open();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Auf Katalog zurücksetzen: Ruhephase (Bogenhanf)",
      }),
    );
    await screen.findByText(SAVED);
    expect(sent(fetchFn)).toEqual([{ dormancyFrom: null, dormancyUntil: null }]);
  });

  it("US-BES-09 'Auf Katalog zurücksetzen' of my watering interval sends null for that interval only", async () => {
    const own = entry(
      { wateringGrowthDays: { catalog: null, own: 7, effective: 7, source: "profile" } },
      true,
    );
    const fetchFn = fakeServer({ entries: [own] });
    open();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Auf Katalog zurücksetzen: Gießintervall Wachstumsphase (Bogenhanf)",
      }),
    );
    await screen.findByText(SAVED);
    expect(sent(fetchFn)).toEqual([{ wateringGrowthDays: null }]);
  });

  it("US-BES-09 'Auf Katalog zurücksetzen' of my growth location sends null for that location", async () => {
    const own = entry(
      { growthLocation: { catalog: null, own: "l1", effective: "l1", source: "profile" } },
      true,
    );
    const fetchFn = fakeServer({ entries: [own] });
    open();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Auf Katalog zurücksetzen: Soll-Standort Wachstumsphase (Bogenhanf)",
      }),
    );
    await screen.findByText(SAVED);
    expect(sent(fetchFn)).toEqual([{ growthLocationId: null }]);
  });

  it("US-BES-09 'Auf Katalog zurücksetzen' of my own hints sends null for the hints", async () => {
    const own = entry(
      {
        ownHints: {
          catalog: null,
          own: "Mag keine Zugluft",
          effective: "Mag keine Zugluft",
          source: "profile",
        },
      },
      true,
    );
    const fetchFn = fakeServer({ entries: [own] });
    open();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Auf Katalog zurücksetzen: Eigene Hinweise (Bogenhanf)",
      }),
    );
    await screen.findByText(SAVED);
    expect(sent(fetchFn)).toEqual([{ ownHints: null }]);
  });

  it("US-BES-09 a refusal stays visible with the text of the error (P-10)", async () => {
    fakeServer({
      entries: [entry()],
      save: () =>
        response(404, {
          error: { code: "location.not_found", text: "Diesen Standort gibt es nicht." },
        }),
    });
    open();
    await userEvent.selectOptions(
      await screen.findByLabelText("Soll-Standort Ruhephase für „Bogenhanf“"),
      "l2",
    );
    await userEvent.click(screen.getByRole("button", { name: "Sichern: Bogenhanf" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Diesen Standort gibt es nicht.",
    );
    expect(screen.queryByText(SAVED)).toBeNull();
    // Only a key conflict has the control that frees its key (US-QS-03).
    expect(screen.queryByRole("button", { name: "Hinweis schließen" })).toBeNull();
  });

  it("US-QS-03 · P-10 a key conflict of the save offers 'Hinweis schließen', which clears the notice and returns the focus to the save", async () => {
    fakeServer({
      entries: [entry()],
      save: () => response(409, { error: { code: "idempotency.key_conflict", text: "Konflikt." } }),
    });
    open();
    await userEvent.selectOptions(
      await screen.findByLabelText("Soll-Standort Ruhephase für „Bogenhanf“"),
      "l2",
    );
    const save = screen.getByRole("button", { name: "Sichern: Bogenhanf" });
    await userEvent.click(save);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Deine erste Eingabe ist gesichert.");
    await userEvent.click(within(alert).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.activeElement).toBe(save);
  });

  it("US-QS-32 · SG-COLOR-06 the save is inactive while nothing changed and turns into the primary fill once a value changed, never white on white (issue 1969)", async () => {
    fakeServer({ entries: [entry()] });
    open();
    const save = await screen.findByRole("button", { name: "Sichern: Bogenhanf" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    await userEvent.selectOptions(
      screen.getByLabelText("Soll-Standort Wachstumsphase für „Bogenhanf“"),
      "l1",
    );
    const enabled = screen.getByRole("button", { name: "Sichern: Bogenhanf" });
    expect((enabled as HTMLButtonElement).disabled).toBe(false);
    const classes = enabled.className.split(/\s+/);
    expect(classes).toContain("bg-primary");
    expect(classes).toContain("text-primary-foreground");
    // The caller's classes win over the variant (DS-31): a page-coloured fill would hide the primary one.
    expect(classes).not.toContain("bg-background");
    expect(enabled.parentElement?.className.split(/\s+/)).not.toContain("bg-primary");
  });

  it("US-QS-32 · SG-SHEET-04 the save has no sticky footer: its action sits in the bar, after the last field of the form", async () => {
    fakeServer({ entries: [entry()] });
    open();
    const save = await screen.findByRole("button", { name: "Sichern: Bogenhanf" });
    expect(document.querySelectorAll("[class*='bottom-0']")).toHaveLength(0);
    const form = save.closest("form") ?? document.getElementById(save.getAttribute("form") ?? "");
    expect(form).not.toBeNull();
    const fields = Array.from(form?.querySelectorAll("input, select, textarea") ?? []);
    const last = fields[fields.length - 1];
    expect(last).toBeDefined();
    // Without a sheet around it (a layer draws the bar of a phone sheet above the title) the pair is a plain row at the end.
    expect(
      ((last as Element).compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    ).toBe(true);
  });

  it("US-BES-09 a double tap on save sends one request", async () => {
    let finish: (r: Response) => void = () => undefined;
    const fetchFn = fakeServer({
      entries: [entry()],
      save: () => new Promise<Response>((resolve) => (finish = resolve)),
    });
    open();
    await userEvent.selectOptions(
      await screen.findByLabelText("Soll-Standort Wachstumsphase für „Bogenhanf“"),
      "l1",
    );
    const save = screen.getByRole("button", { name: "Sichern: Bogenhanf" });
    await userEvent.dblClick(save);
    finish(new Response("{}", { status: 200 }));
    await screen.findByText(SAVED);
    expect(puts(fetchFn)).toHaveLength(1);
  });
});

describe("US-BES-09 'Auf Katalog zurücksetzen' keeps what I typed elsewhere (SG-FORM-06)", () => {
  /** A profile with an own zone and an own interval, on a server that takes each write over. */
  async function openOwn(change: Partial<CareProfileEntry["profile"]>) {
    const zone = { catalog: "z3", own: "z2", effective: "z2", source: "profile" } as const;
    const days = { catalog: null, own: 7, effective: 7, source: "profile" } as const;
    const state = {
      entries: [entry({ lightZone: zone, wateringGrowthDays: days }, true)],
      save: () => {
        state.entries = [entry({ lightZone: zone, wateringGrowthDays: days, ...change }, true)];
        return response(200, {});
      },
    };
    const fetchFn = fakeServer(state);
    open();
    await screen.findByLabelText("Lichtzone für „Bogenhanf“");
    return fetchFn;
  }
  const field = (name: string) =>
    screen.getByLabelText<HTMLInputElement>(`${name} für „Bogenhanf“`);
  const hints = () => field("Eigene Hinweise");
  const growth = () => field("Gießintervall Wachstumsphase");
  const resetOf = (label: string) =>
    userEvent.click(
      screen.getByRole("button", { name: `Auf Katalog zurücksetzen: ${label} (Bogenhanf)` }),
    );

  it("US-BES-09 the other fields keep their typed input, and 'Sichern' still sends it", async () => {
    const fetchFn = await openOwn({
      lightZone: { catalog: "z3", own: null, effective: "z3", source: "catalog" },
    });
    await userEvent.type(hints(), "Mag es hell");
    await userEvent.clear(growth());
    await userEvent.type(growth(), "9");
    await resetOf("Lichtzone");
    await screen.findByText(SAVED);
    await vi.waitFor(() => expect(field("Lichtzone").value).toBe(""));
    expect(hints().value).toBe("Mag es hell");
    expect(growth().value).toBe("9");
    await userEvent.click(screen.getByRole("button", { name: "Sichern: Bogenhanf" }));
    await vi.waitFor(() => expect(puts(fetchFn)).toHaveLength(2));
    expect(sent(fetchFn)[1]).toEqual({ wateringGrowthDays: 9, ownHints: "Mag es hell" });
  });

  it("US-BES-09 the reset field shows the catalog, also over what I had typed in it", async () => {
    await openOwn({ wateringGrowthDays: none() });
    await userEvent.clear(growth());
    await userEvent.type(growth(), "9");
    await resetOf("Gießintervall Wachstumsphase");
    await screen.findByText(SAVED);
    await vi.waitFor(() => expect(growth().value).toBe(""));
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Sichern: Bogenhanf" });
    expect(save.disabled).toBe(true);
  });
});

describe("US-BES-10 a care profile kept on a merged proposal is shown, not editable (P-10)", () => {
  it("US-BES-10 shows the notice with the next action and my kept values, without a form", async () => {
    const kept: CareProfileEntry = {
      ...entry(
        {
          ownHints: {
            catalog: null,
            own: "Mein alter Hinweis",
            effective: "Mein alter Hinweis",
            source: "profile",
          },
        },
        true,
      ),
      speciesId: "gone",
      speciesName: "Bogenhanf",
      activeSpecimens: 0,
      mergedInto: {
        speciesId: "s1",
        speciesName: "Bogenhanf",
        speciesLatinName: "Dracaena trifasciata",
        speciesGermanName: "Bogenhanf",
      },
      notice: { code: "proposal_merged" },
    };
    fakeServer({ entries: [entry(), kept] });
    open();
    expect(
      await screen.findByRole("heading", { name: "Dein zusammengeführter Vorschlag" }),
    ).toBeTruthy();
    expect(screen.getByText(/zusammengeführt\./)).toBeTruthy();
    expect(screen.getByText(/übernimm von Hand/)).toBeTruthy();
    expect(screen.getByText("Zielart: Bogenhanf")).toBeTruthy();
    expect(screen.getByText("Mein alter Hinweis")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Sichern/ })).toHaveLength(1);
  });

  it("US-BES-10 a kept profile whose target is gone is read-only too: the stored name, no target line, no form (P-10)", async () => {
    const gone: CareProfileEntry = {
      ...entry(
        {
          ownHints: {
            catalog: null,
            own: "Mein alter Hinweis",
            effective: "Mein alter Hinweis",
            source: "profile",
          },
        },
        true,
      ),
      speciesId: "gone",
      speciesName: "Ficus secreta",
      speciesLatinName: "Ficus secreta",
      speciesGermanName: null,
      activeSpecimens: 0,
      wateringHint: null,
      mergedInto: null,
      notice: { code: "merged_target_gone" },
    };
    fakeServer({ entries: [gone] });
    render(withRouter(<CareProfileSection api="http://api" token={token} speciesId="gone" />, "/"));
    expect(
      await screen.findByRole("heading", { name: "Dein zusammengeführter Vorschlag" }),
    ).toBeTruthy();
    expect(screen.getByText(/Diese Art ist nicht mehr im Katalog\./)).toBeTruthy();
    expect(screen.getByText(/Du musst nichts tun\./)).toBeTruthy();
    expect(screen.getByText("Mein alter Hinweis")).toBeTruthy();
    expect(screen.queryByText(/Zielart|Zielsorte/)).toBeNull();
    expect(screen.queryByText(/übernimm von Hand/)).toBeNull();
    expect(screen.queryAllByRole("button", { name: /Sichern/ })).toHaveLength(0);
    expect(document.body.textContent).toContain("Ficus secreta");
    expect(document.body.textContent).not.toContain("Bogenhanf");
  });
});

describe("US-QS-15 SG-TYPE-05 the line of a care profile breaks only between its parts (issue 2675)", () => {
  it("US-QS-15 at 360 px the number of plants and 'Meine Abweichung gilt' are one part each", async () => {
    setViewportWidth(360);
    fakeServer({
      entries: [
        entry(
          { lightZone: { catalog: "z3", own: "z2", effective: "z2", source: "profile" } },
          true,
        ),
      ],
    });
    open();
    const mark = await screen.findByText("Meine Abweichung gilt");
    const line = mark.closest("[data-meta-part]")?.parentElement as HTMLElement;
    expectWholeParts(line, [
      "Dracaena trifasciata ·",
      "2 aktive Pflanzen ·",
      "Meine Abweichung gilt",
    ]);
  });
});
