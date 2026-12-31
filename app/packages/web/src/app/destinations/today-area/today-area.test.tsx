// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { SheetNoticeContext } from "@/shared/patterns/responsive/layer-sheet/layer-host/layer-host";
import { useInvalidate, useQueryClient, type QueryClient } from "@/shared/data";
import { AnniversaryPage, AnniversaryTile } from "@/achievements";
import { TREATMENTS } from "@/care";
import { TODAY_LIST_KEY } from "@/today";
import { TodayArea } from "./today-area";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const treatment = (id: string, name: string, kind: string, text: string) => ({
  id,
  specimenId: `s-${id}`,
  specimenName: name,
  reason: `Grund ${id}`,
  agent: null,
  dueAt: "2026-10-01",
  status: { kind, text },
});
/** A hint about incomplete specimens, as the API lists it under Fehlt noch (`SpecimenHint`). */
const noLocation = {
  kind: "location_missing",
  specimenId: "e1",
  specimenName: "Bogenhanf",
  locationId: null,
  text: "„Bogenhanf“ hat noch keinen Standort.",
  nextAction: "Weise der Pflanze einen Standort zu.",
};
/** The same missing location on the list of "Heute": kind `specimen_incomplete`, id `hint:<specimen>:<kind>` (core `todayStatus`). */
const noLocationItem = {
  id: "hint:e1:location_missing",
  kind: "specimen_incomplete",
  specimenId: "e1",
  specimenName: "Bogenhanf",
  text: noLocation.text,
  nextAction: noLocation.nextAction,
  target: "hints",
};
/** The overdue treatment "a" of Aloe on the list of "Heute": id `treatment:<id>` (core `treatmentItem`). */
const todayItem = {
  id: "treatment:a",
  kind: "treatment_overdue",
  specimenId: "s-a",
  specimenName: "Aloe",
  text: "„Aloe“: Läuse – überfällig seit 2 Tagen.",
  nextAction: "Hake den Termin ab.",
  target: "treatments",
};

/** Four further tasks below the tiles (not treatments): the fitted list of "Heute" that shares the address (F-0351). */
const FURTHER_TASKS = [
  {
    id: "f1",
    kind: "specimen_incomplete",
    specimenId: "s-f1",
    specimenName: "Bogenhanf",
    text: "„Bogenhanf“ hat noch keinen Standort.",
    nextAction: "Weise der Pflanze einen Standort zu.",
    target: "hints",
  },
  {
    id: "f2",
    kind: "phase_deviation",
    specimenId: "s-f2",
    specimenName: "Efeu",
    text: "„Efeu“ steht nicht am Soll-Standort.",
    nextAction: "Stelle es um.",
    target: "care_phases",
  },
  {
    id: "f3",
    kind: "measurement_etiolated",
    specimenId: "s-f3",
    specimenName: "Farn",
    text: "„Farn“: Die letzte Messung ist vergeilt/dünn.",
    nextAction: "Stelle die Pflanze heller.",
    target: "measurements",
  },
  {
    id: "f4",
    kind: "specimen_incomplete",
    specimenId: "s-f4",
    specimenName: "Zeder",
    text: "„Zeder“ hat noch keine Lichtzone.",
    nextAction: "Weise eine Lichtzone zu.",
    target: "hints",
  },
];

/** A plant of the watering plan (`GET /watering/plan`, US-MON-05): the row has the plant's own name, no photo and no species line. */
const planned = (specimenId: string, name: string, over: Record<string, unknown> = {}) => ({
  specimenId,
  name,
  marker: null,
  speciesName: null,
  photo: null,
  intervalDays: 7,
  lastWateredOn: "2026-09-30",
  daysSince: 8,
  inDays: -1,
  ...over,
});
/** Ten plants due to be watered (US-MON-05): the page Gießen lists them all in one scroll list, with no paging (issue 2070). */
const TEN_DUE = Array.from({ length: 10 }, (_, i) =>
  planned(`w${i + 1}`, `Gieß ${i + 1}`, { daysSince: 8 + i }),
);

type Setup = {
  treatments?: unknown[];
  hints?: unknown[];
  specimens?: unknown[];
  /** The cards of the planning form: name and location of every plant (US-BEH-01). */
  cards?: unknown[];
  hintsStatus?: number;
  items?: unknown[];
  /** The anniversaries of US-ACH-06 due today; without it the endpoint is not there (no card). */
  anniversaries?: unknown;
  /** The plants of the watering plan, due or later (US-MON-05, US-QS-26). */
  due?: unknown[];
  /** The active plants of the account; a test may change it while the page runs. One without it. */
  plants?: number;
  countStatus?: number;
};

const SPECIMENS = [{ id: "s-a", name: "Aloe", status: "plant" }];
const CARDS = [{ id: "s-a", name: "Aloe", location: "Fensterbank" }];
// The first page and the summary of the plants, as the API answers them (FR-BES-23).
const pageOf = (list: readonly unknown[]) => ({
  cards: list,
  total: list.length,
  next: null,
});
const summaryOf = (list: readonly unknown[]) => ({
  total: list.length,
  unplaced: (list as { location: string | null }[]).filter((c) => c.location === null).length,
  groups: [],
  lastLocation: null,
  anyMeasured: false,
});
/** Five plants on two pages on a phone, with two locations and one plant without one (US-BEH-01). */
const FIVE = [
  { id: "p1", name: "Aloe", location: "Fensterbank" },
  { id: "p2", name: "Basilikum", location: "Fensterbank" },
  { id: "p3", name: "Cyclamen", location: "Balkon" },
  { id: "p4", name: "Dill", location: null },
  { id: "p5", name: "Efeu", location: "Balkon" },
];
/** Nine plants: the search and the location filter of the planning show above eight (F-0101). */
const NINE = [
  ...FIVE,
  { id: "p6", name: "Farn", location: "Fensterbank" },
  { id: "p7", name: "Gummibaum", location: "Balkon" },
  { id: "p8", name: "Hanf", location: "Balkon" },
  { id: "p9", name: "Ilex", location: null },
];
const LOCATIONS = [{ id: "l1", name: "Regal", lightZoneId: null }];

/** A server for the three sections; it returns what is posted. */
function fakeServer(setup: Setup = {}) {
  // The rows the server holds: a write takes its row away or adds one, so the next read shows the change (SG-FEED-01).
  let open: unknown[] = setup.treatments ?? [
    treatment("a", "Aloe", "overdue", "überfällig seit 2 Tagen"),
  ];
  let today: unknown[] = [...(setup.items ?? [])];
  let hintRows: unknown[] = [...(setup.hints ?? [noLocation])];
  const posts: string[] = [];
  const hints = () =>
    setup.hintsStatus && setup.hintsStatus !== 200
      ? response(setup.hintsStatus, { error: { code: "server.error", text: "x" } })
      : response(200, { hints: hintRows });
  const names = (setup.cards ?? setup.specimens ?? CARDS) as { id: string; name: string }[];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      const post = init?.method === "POST";
      if (post) posts.push(path);
      const located = /^\/specimens\/([^/]+)\/location$/.exec(path);
      if (post && located) {
        const id = located[1];
        hintRows = hintRows.filter((h) => (h as { specimenId?: string }).specimenId !== id);
        today = today.filter((i) => (i as { id?: string }).id !== `hint:${id}:location_missing`);
        return response(200, {});
      }
      const answers: Record<string, () => Promise<Response>> = {
        "/today": () => response(200, { date: "2026-10-03", upcoming: 0, items: today }),
        "/treatments": () => {
          if (!post) return response(200, { treatments: open });
          const body = JSON.parse(String(init?.body)) as {
            specimenIds: string[];
            reason: string;
            agent?: string;
            date: string;
          };
          const nameOf = (specimenId: string) =>
            names.find((n) => n.id === specimenId)?.name ?? specimenId;
          const rows = body.specimenIds.map((specimenId) => ({
            id: `new-${specimenId}`,
            specimenId,
            specimenName: nameOf(specimenId),
            reason: body.reason,
            agent: body.agent ?? null,
            dueAt: body.date,
            status: { kind: "today", text: "heute fällig" },
          }));
          open = [...open, ...rows];
          // The server lists a treatment due today on the first card of Heute, as `treatment:<id>` (SG-FEED-01).
          today = [
            ...today,
            ...rows.map((r) => ({
              id: `treatment:${r.id}`,
              kind: "treatment_due",
              specimenId: r.specimenId,
              specimenName: r.specimenName,
              text: `„${r.specimenName}“: ${r.reason} – heute fällig.`,
              nextAction: "Behandle die Pflanze und hake den Termin als erledigt ab.",
              target: "treatments",
            })),
          ];
          return response(201, { treatments: [{}] });
        },
        // The counts of Heute and of the app icon read the light list of the plants due now, not the plan (US-QS-18).
        "/watering/due": () =>
          response(200, {
            due: (setup.due ?? []).filter((r) => (r as { inDays: number }).inDays <= 0),
          }),
        "/watering/plan": () => response(200, { rows: setup.due ?? [] }),
        "/treatments/done": () => response(200, { treatments: [] }),
        "/specimens/count": () =>
          setup.countStatus
            ? response(setup.countStatus, { error: { code: "server.error", text: "x" } })
            : response(200, { count: setup.plants ?? 1, archived: 0 }),
        "/onboarding/hints": () => response(200, { hint: null, guideEnded: false }),
        "/specimens": () => response(200, { specimens: setup.specimens ?? SPECIMENS }),
        "/specimens/cards": () => response(200, pageOf(setup.cards ?? setup.specimens ?? CARDS)),
        "/specimens/cards/summary": () =>
          response(200, summaryOf(setup.cards ?? setup.specimens ?? CARDS)),
        "/specimens/treatable": () =>
          response(200, { specimens: setup.cards ?? setup.specimens ?? CARDS }),
        "/specimens/hints": hints,
        "/locations": () => response(200, { locations: LOCATIONS }),
        "/achievements/anniversaries": () =>
          response(200, setup.anniversaries ?? { calmMode: true }),
      };
      const completed = /^\/treatments\/([^/]+)\/complete$/.exec(path);
      if (completed) {
        const id = completed[1];
        open = open.filter((r) => (r as { id?: string }).id !== id);
        today = today.filter((i) => (i as { id?: string }).id !== `treatment:${id}`);
        return response(200, {
          treatment: { id, done: true, doneAt: "2026-10-03" },
          changed: true,
        });
      }
      return (answers[path] ?? (() => response(404, {})))();
    }),
  );
  return posts;
}

const area = (onOpen: (v: string) => void = () => undefined) => (
  <TodayArea api="http://api" token={async () => "tok"} onOpen={onOpen as never} />
);
function Address() {
  const { pathname, search, hash } = useLocation();
  return <output data-testid="address">{`${pathname}${search}${hash}`}</output>;
}
const address = () => screen.getByTestId("address").textContent;
// A result is said to the shared live region of the app shell (US-QS-32), so the area sits in its announcer.
const show = (path = "/today", onOpen?: (v: string) => void) =>
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={[path]}>
        {area(onOpen)}
        <Address />
      </MemoryRouter>
    </AnnouncerProvider>,
  );
const dialog = (name: string) => screen.findByRole("dialog", { name });
/** A page of the stack of "Heute" is a region named by its h1 (`FullView`, DS-58). */
const page = (name: string) => screen.findByRole("region", { name });

/**
 * The "Seite n von m" texts outside the page: the lists of the overview stay in the document beside a page from 1024 px. They
 * scroll and hold no page (US-QS-15, SG-LIST-01), so a page change finds none (issue 2070).
 */
function positionsBehind(layer: HTMLElement): (string | null)[] {
  return screen
    .queryAllByText(/^Seite \d+ von \d+$/)
    .filter((el) => !layer.contains(el))
    .map((el) => el.textContent);
}

beforeAll(async () => {
  Element.prototype.setPointerCapture ??= () => undefined;
  // jsdom has no matchMedia, the responsive modal reads it.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
  // The sections are lazy parts: loading them first keeps the waits below on the data (#444).
  await Promise.all([
    import("@/today/today-page/today-page"),
    import("@/care/treatments/treatments-page/treatments-page"),
    import("@/collection/other-pages/hints-page/hints-page"),
    import("@/monitoring/watering/watering-list/watering-list"),
    import("@/achievements"),
  ]);
}, 30_000);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

describe("US-VAR-08 the app hands the link of the sources to the rows of Heute", () => {
  it("US-VAR-08 a source of a warning opens its page in a new tab, with the registered link (F-0045)", async () => {
    const url = "https://www.rhs.org.uk/problems/reversion";
    const name = "Royal Horticultural Society (englisch)";
    fakeServer({
      items: [
        {
          id: "variegation:p1",
          kind: "variegation_warning",
          specimenId: "p1",
          specimenName: "Monstera Albo",
          text: "„Monstera Albo“: 3 ganz grüne Blätter in Folge.",
          nextAction: "Schneide den grün gewordenen Trieb ganz heraus.",
          target: "variegation",
          sources: [{ about: "Grüne Triebe", name, url, retrievedAt: "2026-12-31" }],
        },
      ],
    });
    show();
    const link = await screen.findByRole("link", { name });
    expect(link.getAttribute("href")).toBe(url);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.querySelector("svg")).not.toBeNull();
  });
});

describe("US-QS-18 Heute fits one screen", () => {
  it("US-QS-18 Q-39 with an urgent treatment first, it is one amber row and the tile Behandlungen stays: no second entry (issue 1875)", async () => {
    fakeServer({ items: [todayItem] });
    show();
    expect(await screen.findByRole("heading", { level: 1, name: "Heute" })).toBeTruthy();
    const row = await screen.findByRole("link", { name: /Läuse/ });
    expect(row.getAttribute("href")).toBe("/today/treatments");
    expect(row.className).toContain("bg-warning");
    const tiles = within(screen.getByRole("list", { name: "Themen" }));
    expect((await tiles.findByRole("link", { name: /^1 Behandlung$/ })).getAttribute("href")).toBe(
      "/today/treatments",
    );
    expect(tiles.getAllByRole("listitem")).toHaveLength(3);
    // The count stands once, in the tile: no entry of its own beside it (SG-LIST-05).
    expect(screen.queryByRole("link", { name: /^Behandlungen/ })).toBeNull();
    // The line under the title always names the treatments; the amber row is the cue, so it carries no tint.
    const line = screen.getByText(/1 Behandlung offen, davon 1 überfällig/).closest("p");
    expect(line?.className).not.toContain("bg-warning");
    // The topics are pages of the stack: no section of them stands on the overview.
    expect(screen.queryByRole("heading", { level: 2, name: "Behandlungen" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-18 with another item first and open treatments, the Behandlungen tile exists once and the summary names the treatments", async () => {
    fakeServer({
      items: [{ ...todayItem, id: "p", kind: "phase_deviation", target: "care_phases" }],
    });
    show();
    const tiles = within(await screen.findByRole("list", { name: "Themen" }));
    expect((await tiles.findByRole("link", { name: /^1 Behandlung$/ })).textContent).toBe(
      "1 Behandlung",
    );
    expect(tiles.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getAllByRole("link", { name: /Behandlung(en)?$/ })).toHaveLength(1);
    expect(screen.getByText(/1 Behandlung offen, davon 1 überfällig/)).toBeTruthy();
  });

  it("US-QS-18 · P-10 a failed treatments load stays visible on the tile", async () => {
    fakeServer({ items: [todayItem] });
    const fetchFn = vi.mocked(fetch);
    const base = fetchFn.getMockImplementation();
    fetchFn.mockImplementation(async (url, init) =>
      new URL(String(url)).pathname === "/treatments"
        ? response(500, { error: { code: "server.error", text: "x" } })
        : (base as typeof fetch)(url, init),
    );
    show();
    const tile = await screen.findByRole("link", { name: /Behandlungen$/ });
    await waitFor(() => expect(tile.textContent).toContain("unbekannt"));
  });

  it("US-QS-18 as many category tiles stand in a row as their labels fit, and they stack when the text is larger (issue 1019)", async () => {
    fakeServer({ items: [todayItem] });
    show();
    const list = await screen.findByRole("list", { name: "Themen" });
    expect(list.className).toContain("grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))]");
  });

  it("US-QS-18 · issue 1156 tiles of other modules stand after the categories, drawn the same way, and open their page", async () => {
    fakeServer({ items: [todayItem] });
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <TodayArea
          api="http://api"
          token={async () => "tok"}
          onOpen={() => undefined}
          tiles={[
            {
              id: "news",
              tile: (draw) => draw(2, "Neu bei Freunden", "news"),
              page: <p>Clara: 2 × Glücksfeder</p>,
            },
            { id: "locked", tile: () => null, page: null },
          ]}
        />
        <Address />
      </MemoryRouter>,
    );
    const tiles = await screen.findByRole("list", { name: "Themen" });
    const names = within(tiles)
      .getAllByRole("link")
      .map((b) => b.textContent);
    expect(names.at(-1)).toBe("2 Neu bei Freunden");
    // Also with a treatment on the row the tiles are the three categories and the news (owner decision Q-39).
    expect(names).toHaveLength(4);
    await user.click(within(tiles).getByRole("link", { name: /Neu bei Freunden$/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Neu bei Freunden" })).toBeTruthy();
    expect(screen.getByText("Clara: 2 × Glücksfeder")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(address()).toBe("/today/news");
  });

  it("US-QS-18 a tile opens its items as a page by address, with the title as its h1 and the chevron back to Heute", async () => {
    fakeServer();
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("link", { name: /Behandlung(en)?$/ }));
    const region = within(await page("Behandlungen"));
    expect(address()).toBe("/today/treatments");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      await region.findByRole("heading", { level: 2, name: "Offene Behandlungen" }),
    ).toBeTruthy();
    // The chevron goes where system Back goes: to the overview, which keeps its place in the stack (DS-58, SG-NAV-04).
    await user.click(screen.getByRole("button", { name: "Zurück zu Heute" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Heute" })).toBeTruthy();
    expect(address()).toBe("/today");
  });

  it.each([
    ["treatments", "Behandlungen"],
    ["watering", "Gießen"],
    ["hints", "Fehlt noch"],
  ])("US-QS-18 /today/%s is the page %s", async (section, name) => {
    fakeServer();
    show(`/today/${section}`);
    expect(await page(name)).toBeTruthy();
    expect(address()).toBe(`/today/${section}`);
  });

  it.each([
    ["treatments", "Behandlungen"],
    ["watering", "Gießen"],
    ["hints", "Fehlt noch"],
  ])("US-QS-18 the former address /today?sheet=%s leads to the page %s", async (section, name) => {
    fakeServer();
    show(`/today?sheet=${section}`);
    expect(await page(name)).toBeTruthy();
    expect(address()).toBe(`/today/${section}`);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["#behandlungen", "Behandlungen", "treatments"],
    ["#giessen", "Gießen", "watering"],
    ["#fehlt-noch", "Fehlt noch", "hints"],
  ])(
    "US-QS-18 the former address /today%s opens the page %s and the address is replaced",
    async (hash, name, section) => {
      fakeServer();
      show(`/today${hash}`);
      expect(await page(name)).toBeTruthy();
      expect(address()).toBe(`/today/${section}`);
    },
  );

  it("US-QS-18 the former address /today?sheet=tasks leads to Heute, which lists the further tasks itself", async () => {
    fakeServer({ items: [todayItem, ...FURTHER_TASKS] });
    show("/today?sheet=tasks");
    expect(await screen.findByRole("grid", { name: "Weitere Aufgaben" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(address()).toBe("/today");
  });

  it("US-QS-18 an unknown anchor changes nothing", async () => {
    fakeServer();
    show("/today#gibt-es-nicht");
    await screen.findByRole("heading", { level: 1, name: "Heute" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(address()).toBe("/today#gibt-es-nicht");
  });

  it("US-QS-18 the former address of the plan opens the sheet above the page Behandlungen", async () => {
    fakeServer();
    show("/today?sheet=plan");
    expect(await dialog("Behandlung")).toBeTruthy();
    // The sheet is modal: the page below it is hidden from assistive technology while it is open.
    expect(
      screen.getByRole("heading", { level: 1, name: "Behandlungen", hidden: true }),
    ).toBeTruthy();
    expect(address()).toBe("/today/treatments?sheet=plan");
  });

  it("US-QS-04 US-BEH-01 Behandlung planen of a conspicuous plant opens the plan with that plant chosen and listed first; closing drops it", async () => {
    const hint = {
      id: "conspicuous:p3",
      kind: "measurement_conspicuous",
      specimenId: "p3",
      specimenName: "Cyclamen",
      text: "„Cyclamen“: Die letzte Messung war auffällig.",
      nextAction: "Plane einen Termin.",
      target: "treatments",
    };
    fakeServer({ items: [hint], cards: FIVE });
    show();
    await userEvent.click(
      await screen.findByRole("link", { name: "Behandlung planen für Cyclamen" }),
    );
    const sheet = await dialog("Behandlung");
    const boxes = await within(sheet).findAllByRole<HTMLInputElement>("checkbox");
    expect(boxes[0]?.checked).toBe(true);
    expect(within(sheet).getByRole("checkbox", { name: /^Cyclamen/ })).toBe(boxes[0]);
    expect(within(sheet).getByRole("button", { name: /Pflanzen.*1/ })).toBeTruthy();
    expect(boxes.filter((b) => b.checked)).toHaveLength(1);
    // The choice came from the hint, not from the keeper: closing asks nothing.
    await userEvent.click(within(sheet).getByRole("button", { name: "Abbrechen" }));
    await waitFor(() => expect(address()).toBe("/today/treatments"));
  });

  it("US-QS-04 the plan of a plant that is not in the account chooses none", async () => {
    fakeServer({ cards: FIVE });
    show("/today/treatments?sheet=plan&planfor=fremd");
    const sheet = await dialog("Behandlung");
    const boxes = await within(sheet).findAllByRole<HTMLInputElement>("checkbox");
    expect(boxes.some((b) => b.checked)).toBe(false);
  });

  it("US-QS-18 · F-0103 an address with nothing to show opens its page with the empty state, not Heute", async () => {
    fakeServer({ treatments: [], hints: [] });
    show("/today/hints");
    const region = within(await page("Fehlt noch"));
    expect(await region.findByRole("heading", { name: "Nichts fehlt" })).toBeTruthy();
    expect(address()).toBe("/today/hints");
  });

  /** Buttons of the test for Back of the browser and for the typed address. */
  function Browser() {
    const navigate = useNavigate();
    return (
      <>
        <button type="button" onClick={() => void navigate(-1)}>
          Browser zurück
        </button>
        <button type="button" onClick={() => void navigate("/today/hints")}>
          Adresse eingeben
        </button>
      </>
    );
  }
  const showFromCollection = () =>
    render(
      <AnnouncerProvider>
        <MemoryRouter initialEntries={["/collection", "/today/hints"]} initialIndex={1}>
          {area()}
          <Address />
          <Browser />
        </MemoryRouter>
      </AnnouncerProvider>,
    );

  it("US-QS-18 · issue 3080 without a plant the address /today/hints returns to Heute and takes its place in the history", async () => {
    fakeServer({ treatments: [], hints: [], plants: 0 });
    const user = userEvent.setup();
    showFromCollection();
    await waitFor(() => expect(address()).toBe("/today"));
    expect(screen.queryByRole("heading", { name: "Nichts fehlt" })).toBeNull();
    // Back skips the replaced address, so it does not loop back into the redirect.
    await user.click(screen.getByRole("button", { name: "Browser zurück" }));
    expect(address()).toBe("/collection");
  });

  it("US-QS-18 · issue 3080 a plant saved after a return is counted on the next visit, not the earlier zero", async () => {
    const setup: Setup = { treatments: [], hints: [], plants: 0 };
    fakeServer(setup);
    const user = userEvent.setup();
    showFromCollection();
    await waitFor(() => expect(address()).toBe("/today"));
    setup.plants = 1;
    await user.click(screen.getByRole("button", { name: "Adresse eingeben" }));
    expect(await screen.findByRole("heading", { name: "Nichts fehlt" })).toBeTruthy();
    expect(address()).toBe("/today/hints");
  });

  it("US-QS-18 · issue 3080 while the plants are counted the page loads: it does not say „Nichts fehlt“ and does not return", async () => {
    fakeServer({ treatments: [], hints: [], plants: 0 });
    const release = holdPath("/specimens/count");
    show("/today/hints");
    const region = within(await page("Fehlt noch"));
    await waitFor(() => expect(loadingStatuses()).not.toHaveLength(0));
    expect(region.queryByRole("heading", { name: "Nichts fehlt" })).toBeNull();
    expect(address()).toBe("/today/hints");
    release();
    await waitFor(() => expect(address()).toBe("/today"));
  });

  it("US-QS-18 · issue 3080 · P-10 an unknown number of plants keeps the page with its empty state", async () => {
    fakeServer({ treatments: [], hints: [], plants: 0, countStatus: 500 });
    show("/today/hints");
    const region = within(await page("Fehlt noch"));
    expect(await region.findByRole("heading", { name: "Nichts fehlt" })).toBeTruthy();
    expect(address()).toBe("/today/hints");
  });

  it("US-QS-18 · F-0103 a section without a wired page says so and names the way back to Heute", async () => {
    fakeServer();
    const user = userEvent.setup();
    show("/today/anniversaries");
    const region = within(await page("Jubiläen"));
    expect(await region.findByText("Hier gibt es gerade nichts zu zeigen.")).toBeTruthy();
    await user.click(region.getByRole("button", { name: "Zu Heute" }));
    expect(address()).toBe("/today");
  });

  it("US-ONB-05 · F-0103 the page of a locked function names what opens it and leads to its lock page, in place of the list", async () => {
    fakeServer();
    render(
      <MemoryRouter initialEntries={["/today/news"]}>
        <SheetNoticeContext.Provider
          value={(id) =>
            id === "news"
              ? {
                  title: "Freunde: lege noch 3 Pflanzen an",
                  description: "Lade Freunde ein.",
                  action: { label: "Jetzt freischalten", to: "/unlock/friends" },
                }
              : null
          }
        >
          {area()}
        </SheetNoticeContext.Provider>
      </MemoryRouter>,
    );
    const region = within(await page("Neu bei Freunden"));
    expect(region.getByRole("heading", { name: "Freunde: lege noch 3 Pflanzen an" })).toBeTruthy();
    expect(region.getByRole("link", { name: "Jetzt freischalten" }).getAttribute("href")).toBe(
      "/unlock/friends",
    );
  });

  it("US-QS-18 · TE-07 the treatment row in Jetzt dran opens the page Behandlungen", async () => {
    fakeServer({ items: [todayItem] });
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("link", { name: /Läuse/ }));
    expect(await page("Behandlungen")).toBeTruthy();
    expect(address()).toBe("/today/treatments");
  });

  it("US-QS-32 · TE-07 the other actions of Jetzt dran are links to their view", async () => {
    fakeServer({
      items: [{ ...todayItem, id: "p", kind: "phase_deviation", target: "care_phases" }],
    });
    const open = vi.fn();
    show("/today", open);
    const link = await screen.findByRole("link", { name: /^Abweichung/ });
    expect(link.getAttribute("href")).toBe("/collection?view=plants&group=phase");
    expect(open).not.toHaveBeenCalled();
  });

  it("US-QS-18 nothing open says so with the next step, and the tiles stay", async () => {
    fakeServer({ treatments: [], hints: [] });
    show();
    expect(await screen.findByText("Heute steht nichts an")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Zur Sammlung" }).length).toBeGreaterThan(0);
    expect(await screen.findByRole("link", { name: /^0 Behandlungen$/ })).toBeTruthy();
  });
});

/** Two plants due to be watered today (US-MON-05). */
const DUE = [
  planned("w1", "Ficus", { lastWateredOn: "2026-10-03", daysSince: 7, inDays: 0 }),
  planned("w2", "Basilikum", { intervalDays: 3, lastWateredOn: null, daysSince: null, inDays: 0 }),
];
const FILTER_NOTICE = "Nur Gießen ist angezeigt.";
const HIDDEN_NOTICE = "Behandlungen und fehlende Angaben sind ausgeblendet.";

describe("US-QS-15 · SG-LIST-01 the notice that the app wires in stands in the one scroll region (issue 2702)", () => {
  it("US-QS-15 · SG-LIST-01 the notice heads the further tasks inside their region, and no second box is marked to scroll", async () => {
    fakeServer({ items: [todayItem, ...FURTHER_TASKS] });
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <TodayArea
          api="http://api"
          token={async () => "tok"}
          onOpen={() => undefined}
          lead={<p role="status">Neu in PflanzenDéx</p>}
        />
      </MemoryRouter>,
    );
    const region = await screen.findByRole("region", { name: "Aufgaben und Neuigkeiten" });
    expect(within(region).getByRole("status").textContent).toBe("Neu in PflanzenDéx");
    expect(within(region).getByRole("grid", { name: "Weitere Aufgaben" })).toBeTruthy();
    expect(document.querySelectorAll("[data-scroll-region]")).toHaveLength(0);
  });
});

describe("US-QS-26 Heute narrowed to the watering tasks by its address", () => {
  it("US-QS-26 /today?tasks=watering shows only the watering tasks: a notice names the filter and what stays hidden, and no category or treatment shows", async () => {
    fakeServer({ due: DUE, items: [todayItem] });
    show("/today?tasks=watering");
    expect(await screen.findByRole("heading", { level: 1, name: "Heute" })).toBeTruthy();
    expect(screen.getByText(FILTER_NOTICE)).toBeTruthy();
    expect(screen.getByText(HIDDEN_NOTICE)).toBeTruthy();
    expect(await screen.findByText("Ficus")).toBeTruthy();
    expect(screen.getByText("Basilikum")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Themen" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Behandlung/ })).toBeNull();
    expect(screen.queryByText(/überfällig seit 2 Tagen/)).toBeNull();
    expect(address()).toBe("/today?tasks=watering");
  });

  it("US-QS-26 · US-MON-05 WL-3 each watering row keeps its one button: it writes the watering on the row of the filtered list", async () => {
    fakeServer({ due: DUE });
    show("/today?tasks=watering");
    expect(await screen.findByRole("button", { name: "Gießen eintragen bei Ficus" })).toBeTruthy();
  });

  it('US-QS-26 the button "Alle Aufgaben zeigen" clears the filter: the address loses it and the whole day with its tiles shows again', async () => {
    fakeServer({ due: DUE, items: [todayItem] });
    const user = userEvent.setup();
    show("/today?tasks=watering");
    await user.click(await screen.findByRole("button", { name: "Alle Aufgaben zeigen" }));
    expect(address()).toBe("/today");
    const tiles = within(await screen.findByRole("list", { name: "Themen" }));
    expect(tiles.getByRole("link", { name: /^2 Gießen$/ })).toBeTruthy();
    expect(screen.queryByText(FILTER_NOTICE)).toBeNull();
  });

  it("US-QS-26 with nothing due the filtered page still says what it shows and why the list is empty (P-09, P-10)", async () => {
    fakeServer({ due: [] });
    show("/today?tasks=watering");
    expect(await screen.findByText("7 Tage lang nichts fällig")).toBeTruthy();
    expect(screen.getByText("Pflanzen ohne Gießintervall fehlen hier.")).toBeTruthy();
    expect(screen.getByText(FILTER_NOTICE)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Alle Aufgaben zeigen" })).toBeTruthy();
  });

  it("US-QS-26 an unknown tasks value shows the whole day without a notice", async () => {
    fakeServer({ due: DUE, items: [todayItem] });
    show("/today?tasks=treatments");
    expect(await screen.findByRole("list", { name: "Themen" })).toBeTruthy();
    expect(screen.queryByText(FILTER_NOTICE)).toBeNull();
    expect(screen.queryByRole("button", { name: "Alle Aufgaben zeigen" })).toBeNull();
  });
});

describe("US-QS-18 Heute stays one column, with or without an anniversary", () => {
  const ANNIVERSARY = {
    calmMode: false,
    items: [
      {
        specimenId: "s-a",
        name: "Aloe",
        months: 12,
        date: "2026-10-03",
        caughtOn: "2025-10-03",
        first: null,
        latest: null,
      },
    ],
  };
  /** The frame of Heute: its content column is the first child, the pane column the second one (US-QS-15). */
  const columns = (container: HTMLElement) => {
    const frame = container.querySelector("[data-layer-host]") as HTMLElement;
    return {
      content: frame.firstElementChild as HTMLElement,
      pane: frame.lastElementChild as HTMLElement,
    };
  };

  it("US-ACH-06 the anniversaries are a tile in the content column, never a column beside it (#1027, issue 1662)", async () => {
    fakeServer({ anniversaries: ANNIVERSARY });
    const { container } = render(
      <MemoryRouter initialEntries={["/today"]}>
        <TodayArea
          api="http://api"
          token={async () => "tok"}
          onOpen={(() => undefined) as never}
          tiles={[
            {
              id: "anniversaries",
              tile: (draw) => (
                <AnniversaryTile api="http://api" token={async () => "tok"} tile={draw} />
              ),
              page: <AnniversaryPage api="http://api" token={async () => "tok"} />,
            },
          ]}
        />
      </MemoryRouter>,
    );
    const tile = await screen.findByRole("link", { name: "1 Jubiläum" });
    const { content, pane } = columns(container);
    expect(content.contains(tile)).toBe(true);
    expect(pane.contains(tile)).toBe(false);
    expect(pane.childElementCount).toBe(0);
  });

  it("US-QS-18 Heute without an anniversary has the same two columns: the pane column stays empty (#1027)", async () => {
    fakeServer();
    const { container } = show();
    await screen.findByRole("heading", { level: 1, name: "Heute" });
    const { content, pane } = columns(container);
    expect(content.contains(screen.getByRole("heading", { level: 1, name: "Heute" }))).toBe(true);
    expect(pane.childElementCount).toBe(0);
  });
});

describe("US-QS-18 the pages keep the actions of their items", () => {
  it("US-QS-18 · US-BEH-03 Erledigt works on the page Behandlungen, says what was ticked off and the row keeps its undo", async () => {
    const posts = fakeServer();
    const user = userEvent.setup();
    show("/today/treatments");
    await user.click(
      await screen.findByRole("button", { name: "Grund a bei Aloe als erledigt abhaken" }),
    );
    expect(
      await screen.findByRole("button", { name: "Rückgängig: Grund a bei Aloe" }),
    ).toBeTruthy();
    expect(posts).toEqual(["/treatments/a/complete"]);
  });

  it("US-QS-15 · US-QS-18 · US-BEH-02 · SG-LIST-10 the open treatments stand under Überfällig, Heute and Später with a short chip, and no page", async () => {
    setViewportWidth(768);
    fakeServer({
      treatments: [
        treatment("a", "Aloe", "overdue", "überfällig seit 10 Tagen"),
        treatment("b", "Efeu", "overdue", "überfällig seit 3 Tagen"),
        treatment("c", "Farn", "today", "heute fällig"),
        treatment("d", "Gummibaum", "soon", "in 2 Tagen"),
      ],
    });
    show("/today/treatments");
    const layer = within(await page("Behandlungen"));
    await layer.findAllByRole("grid", { name: "Offene Behandlungen" });
    // One list of due items: the sections in the order of SG-LIST-10, each with its count, and every row on it at once.
    expect(layer.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Überfällig · 2\u00a0Termine",
      "Heute · 1\u00a0Termin",
      "Später · 1\u00a0Termin",
    ]);
    expect(layer.getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual([
      "Aloe",
      "Efeu",
      "Farn",
      "Gummibaum",
    ]);
    expect(layer.getByText("10 Tage überfällig").textContent).toBe("10\u00a0Tage überfällig");
    expect(layer.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(layer.queryByRole("button", { name: "Weiter" })).toBeNull();
  });

  it("US-QS-15 · US-QS-18 · F-0351 ten open treatments are all on the list of the page: no page and no Weiter", async () => {
    setViewportWidth(768);
    const ten = Array.from({ length: 10 }, (_, i) =>
      treatment(`t${i}`, `Pflanze ${i + 1}`, "overdue", `überfällig seit ${i + 1} Tagen`),
    );
    // Four further tasks under the tiles: a scrolling list on the same screen (US-QS-19).
    fakeServer({ treatments: ten, items: [todayItem, ...FURTHER_TASKS] });
    show("/today/treatments");
    const layer = await page("Behandlungen");
    const [list] = await within(layer).findAllByRole("grid", { name: "Offene Behandlungen" });
    expect(within(list as HTMLElement).getAllByRole("heading", { level: 4 })).toHaveLength(10);
    expect(within(layer).queryByRole("button", { name: "Weiter" })).toBeNull();
    expect(within(layer).queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    // The further tasks of the overview hold no page either (issue 2070, US-QS-15).
    expect(positionsBehind(layer)).toEqual([]);
  });

  it("US-QS-15 · US-QS-18 · US-QS-19 · US-MON-05 WL-1 ten due plants are one scroll list on the page Gießen, under Überfällig, with no paging", async () => {
    setViewportWidth(768);
    fakeServer({ items: [todayItem, ...FURTHER_TASKS], due: TEN_DUE });
    show("/today/watering");
    const layer = await page("Gießen");
    const names = (await within(layer).findAllByText(/^Gieß \d+$/)).map((el) => el.textContent);
    expect(names).toEqual(Array.from({ length: 10 }, (_, i) => `Gieß ${i + 1}`));
    expect(
      within(layer).getAllByRole("button", { name: /^Gießen eintragen bei Gieß \d+$/ }),
    ).toHaveLength(10);
    expect(within(layer).queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(within(layer).queryByRole("button", { name: "Weiter" })).toBeNull();
    expect(positionsBehind(layer)).toEqual([]);
  });

  it("US-QS-18 · A-05 the page Behandlungen switches between Offen and Erledigt; the done ones show only under Erledigt", async () => {
    fakeServer();
    const user = userEvent.setup();
    show("/today/treatments");
    const layer = await page("Behandlungen");
    const group = within(layer).getByRole("group", { name: "Behandlungen anzeigen" });
    expect(within(group).getByRole("button", { name: "Offen" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(within(layer).queryByText("Noch keine Behandlung erledigt.")).toBeNull();
    await user.click(within(group).getByRole("button", { name: "Erledigt" }));
    expect(await within(layer).findByText("Noch keine Behandlung erledigt.")).toBeTruthy();
    expect(within(layer).queryByRole("button", { name: /als erledigt abhaken/ })).toBeNull();
    // The heading of the part is no bigger than the title of the page: it is only for screen readers (US-QS-18).
    expect(
      within(layer).getByRole("heading", { level: 2, name: "Erledigte Behandlungen" }).className,
    ).toContain("sr-only");
  });

  it("US-QS-15 · US-BEH-01 · A-04 · F-0101 the planning is a sheet with search, a location filter (above 8 plants) and one scroll list of plants; saving returns to Behandlungen", async () => {
    const posts = fakeServer({ cards: NINE });
    const user = userEvent.setup();
    show("/today/treatments");
    await user.click(await screen.findByRole("button", { name: "Behandlung planen" }));
    const form = await dialog("Behandlung");
    // A list in a layer is its scroll content (US-QS-15): every plant, no pages, search and location filter above the list.
    expect(within(form).getByRole("grid", { name: "Pflanzen" }).children).toHaveLength(9);
    expect(within(form).queryByText(/Seite \d+ von \d+/)).toBeNull();
    await user.type(within(form).getByRole("searchbox", { name: "Pflanze suchen" }), "EFE");
    expect(within(form).queryByRole("checkbox", { name: /^Aloe/ })).toBeNull();
    expect(within(form).getByRole("checkbox", { name: /^Efeu/ })).toBeTruthy();
    await user.clear(within(form).getByRole("searchbox", { name: "Pflanze suchen" }));
    await user.selectOptions(within(form).getByRole("combobox", { name: "Standort" }), "Balkon");
    const balcony = within(form).getByRole("grid", { name: "Pflanzen" });
    expect(within(balcony).getAllByRole("row")).toHaveLength(4);
    await user.selectOptions(within(form).getByRole("combobox", { name: "Standort" }), "");
    await user.click(within(form).getByRole("checkbox", { name: /^Aloe/ }));
    // The date and the reason are one view further; the save is in the bar of the layer (SG-SHEET-04), not in a footer.
    await user.click(within(form).getByRole("button", { name: "Termin" }));
    await user.type(within(form).getByLabelText(/Grund/), "Läuse");
    // The save button stands in the bar and submits the form by its id.
    const save = within(form).getByRole("button", { name: "Behandlung sichern" });
    expect(document.getElementById(save.getAttribute("form") ?? "")?.tagName).toBe("FORM");
    await user.click(within(form).getByRole("button", { name: "Behandlung sichern" }));
    await waitFor(() => expect(posts).toContain("/treatments"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Behandlung" })).toBeNull());
    expect(address()).toBe("/today/treatments");
    expect(await screen.findByText(/Termin.* geplant/)).toBeTruthy();
  });

  it("US-QS-15 · SG-SHEET-04 the save of the plan stands in the bar of a layer at every width: the sheet's bar, then the bar pinned under the list of a dialog and a pane", async () => {
    fakeServer({ cards: FIVE });
    const user = userEvent.setup();
    setViewportWidth(360);
    show("/today/treatments");
    await user.click(await screen.findByRole("button", { name: "Behandlung planen" }));
    const sheet = await dialog("Behandlung");
    const inBar = await waitFor(() => {
      const found = within(sheet).getByRole("button", { name: "Behandlung sichern" });
      expect(found.closest("[data-form-bar]")).not.toBeNull();
      return found;
    });
    expect(inBar.closest("[data-sheet-pinned]")).toBeNull();
    expect(within(sheet).getByRole("button", { name: "Abbrechen" })).toBeTruthy();
    cleanup();
    // From 768 px the plan keeps no primary action of its own: the same pair stands in the top bar above the scroll region.
    for (const width of [768, 1280]) {
      setViewportWidth(width);
      show("/today/treatments");
      await user.click(await screen.findByRole("button", { name: "Behandlung planen" }));
      const layer = await screen.findByRole("dialog", { name: "Behandlung" });
      const pinned = await within(layer).findByRole("button", { name: "Behandlung sichern" });
      expect(pinned.closest("[data-sheet-pinned]")).toBeNull();
      expect(pinned.closest("[data-form-bar]")).not.toBeNull();
      expect(pinned.closest("[data-top-bar]")).not.toBeNull();
      expect(
        within(layer).getByRole("grid", { name: "Pflanzen" }).closest("[data-top-bar]"),
      ).toBeNull();
      expect(layer.querySelector("[data-layer-bar]")).toBeNull();
      expect(within(layer).getAllByRole("button", { name: "Abbrechen" })).toHaveLength(1);
      cleanup();
    }
  });

  it("US-BEH-01 · A-04 · US-QS-32 an invalid plan opens the view of the first missing entry: no plant, then no reason", async () => {
    fakeServer({ cards: FIVE });
    const user = userEvent.setup();
    show("/today/treatments");
    await user.click(await screen.findByRole("button", { name: "Behandlung planen" }));
    const form = await dialog("Behandlung");
    await user.click(within(form).getByRole("button", { name: "Behandlung sichern" }));
    expect(await within(form).findByText("Wähle mindestens eine Pflanze.")).toBeTruthy();
    expect(
      within(form)
        .getByRole("button", { name: "Pflanzen (0), 1 Angabe fehlt" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    // A plant is chosen, the reason is missing: the view moves to the reason and names it.
    await user.click(within(form).getByRole("checkbox", { name: /^Aloe/ }));
    await user.click(within(form).getByRole("button", { name: "Behandlung sichern" }));
    expect(
      await within(form).findByText("Nenne einen Grund, zum Beispiel Wollläuse."),
    ).toBeTruthy();
    expect(
      within(form)
        .getByRole("button", { name: "Termin, 1 Angabe fehlt" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    // The text is committed before the view moves and the reason takes the focus, one commit later: wait for the focus.
    await waitFor(() => expect(within(form).getByLabelText(/Grund/)).toBe(document.activeElement));
  });

  it("US-QS-18 · US-BEH-03 the done treatments of all plants are listed on the page under Erledigt, with their plant", async () => {
    fakeServer();
    const user = userEvent.setup();
    show("/today/treatments");
    await user.click(await screen.findByRole("button", { name: "Erledigt" }));
    expect(await screen.findByText("Noch keine Behandlung erledigt.")).toBeTruthy();
  });

  it("US-QS-18 · US-PHA-03 a plant without a location gets one inline on the page Fehlt noch", async () => {
    const posts = fakeServer();
    const user = userEvent.setup();
    show("/today/hints");
    await user.selectOptions(await screen.findByLabelText("Standort für „Bogenhanf“"), "l1");
    await user.click(screen.getByRole("button", { name: "Standort setzen: Bogenhanf" }));
    await waitFor(() => expect(posts).toContain("/specimens/e1/location"));
  });

  it("US-QS-18 · US-MON-05 · F-0025 the page Gießen shows the empty state with its next step", async () => {
    fakeServer();
    show("/today/watering");
    expect(await screen.findByText("7 Tage lang nichts fällig")).toBeTruthy();
    expect(screen.getByText("Pflanzen ohne Gießintervall fehlen hier.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gießintervall eintragen" })).toBeTruthy();
  });
});

describe("US-QS-18 every category keeps its next action (P-09, P-10)", () => {
  it("US-QS-18 · US-BES-08 no hints say so with the way to the collection", async () => {
    fakeServer({ hints: [] });
    const open = vi.fn();
    const user = userEvent.setup();
    show("/today/hints", open);
    const empty = await screen.findByRole("heading", { level: 2, name: "Nichts fehlt" });
    await user.click(
      within(empty.parentElement as HTMLElement).getByRole("button", { name: "Zur Sammlung" }),
    );
    expect(open).toHaveBeenCalledWith("collection");
  });

  it("US-QS-18 · US-BEH-02 · issue 2233 no open treatment offers planning one, once: the empty line does not repeat it", async () => {
    fakeServer({ treatments: [] });
    show("/today/treatments");
    const layer = await page("Behandlungen");
    const empty = await within(layer).findByText(/^Keine offenen Behandlungen\.$/);
    expect(await within(layer).findAllByRole("button", { name: "Behandlung planen" })).toHaveLength(
      1,
    );
    expect(
      within(empty.parentElement as HTMLElement).queryByRole("button", {
        name: "Behandlung planen",
      }),
    ).toBeNull();
  });

  it("US-QS-18 · US-BEH-01 without a plant the treatments offer Pflanze anlegen", async () => {
    fakeServer({ treatments: [], specimens: [] });
    show("/today/treatments");
    const empty = await screen.findByText(/^Keine offenen Behandlungen\.$/);
    expect(
      within(empty.parentElement as HTMLElement)
        .getByRole("link", { name: "Pflanze anlegen" })
        .getAttribute("href"),
    ).toBe("/collection?view=plants&sheet=new-plant");
  });

  it("US-QS-18 · P-10 a failing category says so on its tile and on its page; the other tiles stay usable", async () => {
    fakeServer({ hintsStatus: 500 });
    const user = userEvent.setup();
    show();
    const tiles = within(await screen.findByRole("list", { name: "Themen" }));
    // The tile reads "unbekannt" (an unknown count is no number, P-08), the summary names the same category and says why (SG-COPY-03).
    expect(await tiles.findByRole("link", { name: /^unbekannt Fehlt noch$/ })).toBeTruthy();
    expect(screen.getByText(/^Fehlt noch: nicht geladen$/)).toBeTruthy();
    expect(screen.queryByText(/Hinweise: nicht geladen/)).toBeNull();
    await user.click(tiles.getByRole("link", { name: /Fehlt noch$/ }));
    const alert = await within(await page("Fehlt noch")).findByRole("alert");
    expect(within(alert).getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });
});

/** Holds the answer of one path until the returned function is called (US-QS-14 issue 1697). */
function holdPath(path: string): () => void {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((done) => {
    release = done;
  });
  const fetchFn = vi.mocked(fetch);
  const base = fetchFn.getMockImplementation() as typeof fetch;
  fetchFn.mockImplementation(async (url, init) => {
    if (new URL(String(url)).pathname === path) await gate;
    return base(url, init);
  });
  return release;
}

/** The loading statuses of the page: the status texts that say a part is loading (DS-56), not the messages. */
const loadingStatuses = () =>
  screen.queryAllByRole("status").filter((s) => /geladen|lädt/.test(s.textContent ?? ""));

describe("US-QS-14 issue 1697 · Heute loads its counts behind one skeleton", () => {
  it("US-QS-14 issue 1697 · a slow count shows one skeleton for the region, then its tiles and summary once, never a tile of its own", async () => {
    fakeServer({ items: [todayItem] });
    const release = holdPath("/watering/due");
    show();
    await waitFor(() => expect(loadingStatuses()).toHaveLength(1));
    expect(screen.queryByRole("list", { name: "Themen" })).toBeNull();
    expect(screen.queryByText("lädt …")).toBeNull();
    release();
    const tiles = within(await screen.findByRole("list", { name: "Themen" }));
    expect(tiles.getByRole("link", { name: /^0 Gießen$/ })).toBeTruthy();
    expect(loadingStatuses()).toHaveLength(0);
  });

  it("US-QS-14 issue 1697 · a fast load of the counts shows no loading status at all", async () => {
    fakeServer({ items: [todayItem] });
    show();
    expect(await screen.findByRole("list", { name: "Themen" })).toBeTruthy();
    expect(loadingStatuses()).toHaveLength(0);
  });
});

/** How many GET requests the test server got for `path`: the server is the global fetch mock. */
const requestsTo = (path: string) =>
  vi
    .mocked(fetch)
    .mock.calls.filter(
      ([url, init]) => new URL(String(url)).pathname === path && (init?.method ?? "GET") === "GET",
    ).length;

/**
 * A tick-off made outside the sheets of Heute, the way the plant detail's care path makes one: it completes the treatment
 * and invalidates the treatments with the key of the open list (`useInvalidate(TREATMENTS)`, SG-FEED-01).
 */
function OutsideTickOff() {
  const invalidate = useInvalidate(TREATMENTS);
  return (
    <button
      type="button"
      onClick={() => {
        void fetch("http://api/treatments/a/complete", { method: "POST" }).then(() => invalidate());
      }}
    >
      Außerhalb abhaken
    </button>
  );
}

describe("US-QS-18 SG-FEED-01 a write in a sheet of Heute changes the first card of the day", () => {
  it("US-QS-18 · SG-FEED-01 after a tick-off on the page Behandlungen (beside the overview from 1024 px) the first card no longer names that treatment", async () => {
    setViewportWidth(1280);
    fakeServer({ items: [todayItem] });
    const user = userEvent.setup();
    show();
    expect(await screen.findByText(/Läuse/)).toBeTruthy();
    await user.click(await screen.findByRole("link", { name: /Läuse/ }));
    const layer = await page("Behandlungen");
    await user.click(
      await within(layer).findByRole("button", {
        name: "Grund a bei Aloe als erledigt abhaken",
      }),
    );
    expect(
      await within(layer).findByRole("button", { name: "Rückgängig: Grund a bei Aloe" }),
    ).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/Läuse/)).toBeNull());
  });

  it("US-QS-18 · SG-FEED-01 after a location is set from Fehlt noch the first card no longer asks for it", async () => {
    setViewportWidth(1280);
    fakeServer({ items: [noLocationItem] });
    const user = userEvent.setup();
    show();
    expect(await screen.findByText(/keinen\s+Standort/)).toBeTruthy();
    await user.click(await screen.findByRole("link", { name: /^1 Fehlt noch$/ }));
    const layer = await page("Fehlt noch");
    await user.selectOptions(await within(layer).findByLabelText("Standort für „Bogenhanf“"), "l1");
    await user.click(within(layer).getByRole("button", { name: "Standort setzen: Bogenhanf" }));
    expect(
      await within(layer).findByRole("heading", { level: 2, name: "Nichts fehlt" }),
    ).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/keinen\s+Standort/)).toBeNull());
  });

  it("US-QS-18 · SG-FEED-01 a planned treatment is listed in Offen of the page Behandlungen at once, without a reload", async () => {
    fakeServer({ treatments: [] });
    const user = userEvent.setup();
    show("/today/treatments");
    const layer = await page("Behandlungen");
    const empty = await within(layer).findByText(/^Keine offenen Behandlungen\.$/);
    expect(empty).toBeTruthy();
    // The one "Behandlung planen" of the layer; the empty line does not repeat it (SG-STATE-01, issue 2233).
    await user.click(await within(layer).findByRole("button", { name: "Behandlung planen" }));
    const form = await dialog("Behandlung");
    // The only plant is chosen already (F-0101).
    expect(
      ((await within(form).findByRole("checkbox", { name: /^Aloe/ })) as HTMLInputElement).checked,
    ).toBe(true);
    await user.click(within(form).getByRole("button", { name: "Termin" }));
    await user.type(within(form).getByLabelText(/Grund/), "Läuse");
    await user.click(within(form).getByRole("button", { name: "Behandlung sichern" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Behandlung" })).toBeNull());
    const open = within(await page("Behandlungen"));
    await open.findAllByRole("grid", { name: "Offene Behandlungen" });
    const list = open.getByRole("region", { name: "Offene Behandlungen" });
    expect(open.queryByText(/^Keine offenen Behandlungen\.$/)).toBeNull();
    expect(within(list).getByRole("heading", { level: 4, name: "Aloe" })).toBeTruthy();
    expect(within(list).getByText(/Läuse/)).toBeTruthy();
  });

  it("US-QS-18 · SG-FEED-01 a treatment planned for today is the first card of Heute at once, with the tiles", async () => {
    setViewportWidth(1280);
    fakeServer({ treatments: [], items: [] });
    const user = userEvent.setup();
    show("/today");
    expect(await screen.findByText("Heute steht nichts an")).toBeTruthy();
    await user.click(await screen.findByRole("link", { name: /^0 Behandlungen$/ }));
    const layer = await page("Behandlungen");
    const empty = await within(layer).findByText(/^Keine offenen Behandlungen\.$/);
    expect(empty).toBeTruthy();
    // The one "Behandlung planen" of the layer; the empty line does not repeat it (SG-STATE-01, issue 2233).
    await user.click(await within(layer).findByRole("button", { name: "Behandlung planen" }));
    // From 1024 px the sheet is a centred dialog over the page, which keeps the pane.
    const form = await screen.findByRole("dialog", { name: "Behandlung" });
    // The only plant is chosen already (F-0101).
    expect(
      ((await within(form).findByRole("checkbox", { name: /^Aloe/ })) as HTMLInputElement).checked,
    ).toBe(true);
    await user.click(within(form).getByRole("button", { name: "Termin" }));
    await user.type(within(form).getByLabelText(/Grund/), "Läuse");
    await user.click(within(form).getByRole("button", { name: "Behandlung sichern" }));
    // The card of Heute names the planned treatment as due today, without a reload.
    expect(await screen.findByText("Heute fällig")).toBeTruthy();
    expect(screen.queryByText("Heute steht nichts an")).toBeNull();
  });

  it("US-QS-18 · SG-FEED-01 a planned treatment shows in Offen when the answer of the list comes after the sheet closed", async () => {
    const posts = fakeServer({ treatments: [] });
    const fetchFn = vi.mocked(fetch);
    const base = fetchFn.getMockImplementation() as typeof fetch;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    let held = false;
    fetchFn.mockImplementation(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (
        path === "/treatments" &&
        init?.method !== "POST" &&
        posts.includes("/treatments") &&
        !held
      ) {
        held = true;
        await gate;
      }
      return base(url, init);
    });
    const user = userEvent.setup();
    show("/today/treatments");
    const layer = await page("Behandlungen");
    const empty = await within(layer).findByText(/^Keine offenen Behandlungen\.$/);
    expect(empty).toBeTruthy();
    // The one "Behandlung planen" of the layer; the empty line does not repeat it (SG-STATE-01, issue 2233).
    await user.click(await within(layer).findByRole("button", { name: "Behandlung planen" }));
    const form = await dialog("Behandlung");
    // The only plant is chosen already (F-0101).
    expect(
      ((await within(form).findByRole("checkbox", { name: /^Aloe/ })) as HTMLInputElement).checked,
    ).toBe(true);
    await user.click(within(form).getByRole("button", { name: "Termin" }));
    await user.type(within(form).getByLabelText(/Grund/), "Läuse");
    await user.click(within(form).getByRole("button", { name: "Behandlung sichern" }));
    await waitFor(() => expect(held).toBe(true));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Behandlung" })).toBeNull());
    const reopened = within(await page("Behandlungen"));
    release();
    const list = await reopened.findByRole("grid", { name: "Offene Behandlungen" });
    expect(within(list).getByText(/Läuse/)).toBeTruthy();
  });

  it("US-QS-18 · SG-FEED-01 a tick-off outside the sheets (the plant detail's care path invalidates the treatments) changes the first card of Heute", async () => {
    fakeServer({ items: [todayItem] });
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/today"]}>
        {area()}
        <OutsideTickOff />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Läuse/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Außerhalb abhaken" }));
    await waitFor(() => expect(screen.queryByText(/Läuse/)).toBeNull());
  });

  it("US-QS-18 · SG-FEED-01 a watering does not load the first card of Heute again, because no kind of the list derives from it", async () => {
    setViewportWidth(1280);
    const posts = fakeServer({ due: DUE, items: [todayItem] });
    const user = userEvent.setup();
    show("/today/watering");
    expect(await screen.findByText(/Läuse/)).toBeTruthy();
    const watering = await screen.findByRole("button", { name: "Gießen eintragen bei Ficus" });
    const todayBefore = requestsTo("/today");
    const dueBefore = requestsTo("/watering/plan");
    await user.click(watering);
    await waitFor(() => expect(posts).toContain("/watering"));
    // The watering list loads again after its write; the card of Heute does not.
    await waitFor(() => expect(requestsTo("/watering/plan")).toBeGreaterThan(dueBefore));
    expect(requestsTo("/today")).toBe(todayBefore);
  });

  it("US-QS-18 · NFR-12 the counts of Heute read the light list of the plants due now, not the plan with its species and photos", async () => {
    fakeServer({ due: DUE, items: [todayItem] });
    show();
    expect(await screen.findByRole("list", { name: "Themen" })).toBeTruthy();
    expect(requestsTo("/watering/due")).toBeGreaterThan(0);
    expect(requestsTo("/watering/plan")).toBe(0);
  });

  it("US-QS-18 a watering on the page refreshes the count of Heute beside it, with its key below the key of the page", async () => {
    setViewportWidth(1280);
    const posts = fakeServer({ due: DUE, items: [todayItem] });
    const user = userEvent.setup();
    show("/today/watering");
    const watering = await screen.findByRole("button", { name: "Gießen eintragen bei Ficus" });
    const countBefore = requestsTo("/watering/due");
    await user.click(watering);
    await waitFor(() => expect(posts).toContain("/watering"));
    await waitFor(() => expect(requestsTo("/watering/due")).toBeGreaterThan(countBefore));
  });

  it("US-QS-18 · SG-FEED-01 once Heute is closed it no longer follows the writes of the app", async () => {
    fakeServer({ items: [todayItem] });
    const user = userEvent.setup();
    let client: QueryClient | undefined;
    function Harness() {
      const [open, setOpen] = useState(true);
      client = useQueryClient();
      return (
        <>
          <button type="button" onClick={() => setOpen(false)}>
            Heute schließen
          </button>
          {open && area()}
          <OutsideTickOff />
        </>
      );
    }
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <Harness />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Läuse/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Heute schließen" }));
    await user.click(screen.getByRole("button", { name: "Außerhalb abhaken" }));
    // The write reached the cache (the treatments are invalidated); the list of Heute must not hear of it.
    await waitFor(() =>
      expect(
        client?.getQueryCache().find({ queryKey: ["care", "treatments", "open"], exact: true })
          ?.state.isInvalidated,
      ).toBe(true),
    );
    const list = client?.getQueryCache().find({ queryKey: TODAY_LIST_KEY, exact: true });
    expect(list).toBeDefined();
    expect(list?.state.isInvalidated).toBe(false);
  });
});

describe("US-QS-18 the page Gießen inside its real stack (DS-58, SG-NAV-05)", () => {
  function Back() {
    const navigate = useNavigate();
    return <button hidden data-testid="back" type="button" onClick={() => void navigate(-1)} />;
  }
  const showStack = (path: string) => {
    render(
      <MemoryRouter initialEntries={["/today", path].filter((p, i) => i === 0 || p !== "/today")}>
        {area()}
        <Address />
        <Back />
      </MemoryRouter>,
    );
  };

  it("US-QS-18 · SG-NAV-04 the chevron 'Zurück zu Heute' returns to the overview of the stack", async () => {
    fakeServer({ due: DUE });
    const user = userEvent.setup();
    showStack("/today");
    await user.click(await screen.findByRole("link", { name: /^2 Gießen$/ }));
    expect(await page("Gießen")).toBeTruthy();
    expect(address()).toBe("/today/watering");
    await user.click(screen.getByRole("button", { name: "Zurück zu Heute" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Heute" })).toBeTruthy();
    expect(address()).toBe("/today");
  });

  it("US-QS-18 · SG-NAV-05 system Back leaves the page for the overview", async () => {
    fakeServer({ due: DUE });
    const user = userEvent.setup();
    showStack("/today");
    await user.click(await screen.findByRole("link", { name: /^2 Gießen$/ }));
    await page("Gießen");
    fireEvent.click(screen.getByTestId("back"));
    expect(await screen.findByRole("heading", { level: 1, name: "Heute" })).toBeTruthy();
    expect(address()).toBe("/today");
  });

  it("US-QS-18 · SG-NAV-04 a page opened by its address has no overview below it: the chevron replaces it with Heute", async () => {
    fakeServer({ due: DUE });
    const user = userEvent.setup();
    show("/today/watering");
    await page("Gießen");
    await user.click(screen.getByRole("button", { name: "Zurück zu Heute" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Heute" })).toBeTruthy();
    expect(address()).toBe("/today");
  });

  it("US-QS-18 · US-MON-05 WL-5 the page has the one bulk button in its bar and no selection mode", async () => {
    fakeServer({ due: DUE });
    show("/today/watering");
    await page("Gießen");
    expect(await screen.findByRole("button", { name: "Alle 2 eintragen" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mehrere auswählen" })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
