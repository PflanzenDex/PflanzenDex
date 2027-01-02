// @vitest-environment jsdom
import { useEffect } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GESTURE_HINT_MAX_WORDS, HINT_MAX_CHARS } from "@pflanzendex/core";
import createdTable from "../onboarding-wizard/created-step/created-step.de.json";
import saveTable from "../onboarding-wizard/save-step/save-step.de.json";
import speciesTable from "../onboarding-wizard/species-step/species-step.de.json";
import whereTable from "../onboarding-wizard/where-question/where-question.de.json";
import { useInvalidate } from "../../../../shared/data";
import { UNDO_MS } from "@/shared/feedback/undo-row/use-undo";
import hintTable from "./hint/hint.de.json";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import {
  expectLargeTitle,
  renderInTopBar,
} from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot.test-helpers";
import { HintNote } from "./hint";
import { TodayIntro } from "./today-intro";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

/** The one note of Heute (US-ONB-07): its text as the keeper reads it, the link phrase included. */
const FUNCTION_NOTE = "Neu unter „Was die App kann“.";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const ZONES = [
  {
    id: "z1",
    name: "Stecklingslicht",
    luxCeiling: 5000,
    ppfd: null,
    sortOrder: 1,
    daylight: false,
  },
  { id: "z2", name: "Zone 2", luxCeiling: 15000, ppfd: null, sortOrder: 2, daylight: false },
  { id: "z3", name: "Zone 3", luxCeiling: 30000, ppfd: null, sortOrder: 3, daylight: false },
  { id: "z4", name: "Zone 4", luxCeiling: 60000, ppfd: null, sortOrder: 4, daylight: false },
];
const HIT = { id: "sp1", latinName: "Monstera deliciosa", germanName: "Fensterblatt" };
const SPECIES = { ...HIT, lightDemandLux: 12000, standardLevel: 2, softLeaf: false };

/** The live regions of the page (polite, assertive, status or alert) whose text contains the word (issue 1612). */
function liveRegionsSaying(word: string) {
  return Array.from(
    document.querySelectorAll("[aria-live], [role='status'], [role='alert']"),
  ).filter((el) => el.textContent?.includes(word));
}

interface World {
  zones: unknown[];
  cards: unknown[];
  archived?: number;
  /** The keeper style answer of the account (US-ONB-03); `chosen: false` until the question is answered. */
  style?: { style: string; chosen: boolean };
  /** The hint state of the account (US-ONB-07, DM-ONB-03): the due hint and the stored end of the guide. */
  hint?: string | null;
  guideEnded?: boolean;
  /** How many ends of the guide fail before one gets through (US-ONB-01, #1803): the connection drops while they are sent. */
  failedDismissals?: number;
  hits?: unknown[];
  locations?: { id: string; name: string; lightZoneId: string | null; kind: string }[];
  writes: { method: string; path: string; body: Record<string, unknown> }[];
}

/** The keeper style question of US-ONB-03: the stored answer and its change. */
function styleAnswer(w: World, path: string, method: string): Promise<Response> | null {
  const hint = hintAnswer(w, path, method);
  if (hint) return hint;
  if (path !== "/onboarding/style") return null;
  if (method === "GET") return response(200, w.style ?? { style: "few", chosen: true });
  return response(200, { style: w.writes.at(-1)?.body["style"] });
}

/** The hints of US-ONB-07: the account's state, and its changes (the guide ends per account). */
function hintAnswer(w: World, path: string, method: string): Promise<Response> | null {
  if (path === "/onboarding/hints")
    return response(200, { hint: w.hint ?? null, guideEnded: !!w.guideEnded });
  if (!path.startsWith("/onboarding/hints/") || method === "GET") return null;
  const last = w.writes.at(-1);
  if (path.endsWith("/first_plant_guide") && last?.body["state"] === "dismissed") {
    if ((w.failedDismissals ?? 0) > 0) {
      w.failedDismissals = (w.failedDismissals ?? 0) - 1;
      return Promise.reject(new TypeError("Failed to fetch"));
    }
    w.guideEnded = true;
  }
  return response(200, { occasion: path.split("/").at(-1) });
}

/** The writes of US-ONB-02: the default location and placing the plant. */
function placeWrite(w: World, path: string, method = "POST"): Promise<Response> | null {
  if (method === "GET" && path === "/locations")
    return response(200, { locations: w.locations ?? [] });
  const style = styleAnswer(w, path, method);
  if (style) return style;
  if (method === "GET") return null;
  if (path === "/locations/defaults") {
    w.locations = [{ id: "l1", name: "Zuhause", lightZoneId: null, kind: "indoor" }];
    return response(201, w.locations[0]);
  }
  if (path === "/specimens/e1/location") return response(200, { id: "e1" });
  if (path === "/locations/l1") return response(200, { id: "l1" });
  if (path === "/light-zones/defaults") {
    w.zones = ZONES;
    return response(201, { zones: ZONES });
  }
  if (path === "/specimens") return response(201, { id: "e1", speciesId: "sp1" });
  return null;
}

function fakeServer(w: World) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      const method = init?.method ?? "GET";
      const read = method === "GET" ? placeWrite(w, u.pathname, method) : null;
      if (read) return read;
      if (method !== "GET") {
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
        w.writes.push({ method, path: u.pathname, body });
        const made = placeWrite(w, u.pathname);
        if (made) return made;
        return response(404, {});
      }
      if (u.pathname === "/light-zones") return response(200, { zones: w.zones });
      if (u.pathname === "/species") return response(200, { species: w.hits ?? [HIT] });
      if (u.pathname === "/species/sp1") return response(200, SPECIES);
      if (u.pathname === "/specimens/count")
        return response(200, { count: w.cards.length, archived: w.archived ?? 0 });
      return response(404, {});
    }),
  );
}

const get = async (url: string) => {
  const r = await fetch(url, { headers: { Authorization: "Bearer tok" } });
  return r.ok
    ? { ok: true as const, value: (await r.json()) as never }
    : { ok: false as const, error: { code: "server.error" } };
};
const LOOKUP = {
  search: async (api: string, _t: string, text: string) => {
    const r = await get(`${api}/species?q=${encodeURIComponent(text)}`);
    return r.ok ? { ok: true as const, value: (r.value as { species: never[] }).species } : r;
  },
  load: (api: string, _t: string, id: string) => get(`${api}/species/${id}`),
};
const open = vi.fn();
// The intro lives on the route "Heute", so it runs inside a router (the stale `?sheet` of US-QS-18 is cleaned there).
const view = () =>
  render(
    <MemoryRouter>
      <TodayIntro
        lookup={LOOKUP}
        api="http://api"
        token={token}
        onOpen={open}
        fallback={<p role="status">Heute wird geladen …</p>}
      >
        <p>Aufgaben des Tages</p>
      </TodayIntro>
    </MemoryRouter>,
  );
const world = (over: Partial<World> = {}): World => ({
  zones: ZONES,
  cards: [],
  writes: [],
  ...over,
});
const paths = () =>
  (fetch as ReturnType<typeof vi.fn>).mock.calls.map(([u]) => new URL(String(u)).pathname);

/**
 * The tasks are mounted while the intro decides (issue 1244), so their text is in the DOM before they are shown: what
 * counts is that they are not hidden.
 */
const tasksHidden = () => {
  const el = screen.queryByText("Aufgaben des Tages");
  return el === null || el.closest("[hidden]") !== null;
};
const tasksShown = () =>
  vi.waitFor(() => {
    const el = screen.getByText("Aufgaben des Tages");
    if (el.closest("[hidden]") !== null) throw new Error("the tasks are still hidden");
    return el;
  });

/** A tap on a suggestion is the choice: it loads the species and opens step 2 at once (F-0181). */
async function pickSpecies() {
  await userEvent.type(await screen.findByLabelText("Art"), "Monstera");
  await userEvent.click(await screen.findByRole("button", { name: /Monstera deliciosa/ }));
}

/**
 * "Überspringen" and then the 8 s of its undo window (SG-FEED-03, F-0333): the clock is faked from here on, and the skip is
 * stored when the window has run out.
 */
async function skipGuide() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await userEvent.click(await screen.findByRole("button", { name: "Überspringen" }));
  await screen.findByText("Einführung übersprungen");
  await act(async () => {
    vi.advanceTimersByTime(UNDO_MS);
  });
}

// A note shows only with its code in hand when its place is drawn (issue 3275); hint-place.test.tsx holds the late code.
beforeAll(async () => {
  await HintNote.load();
});
beforeEach(() => {
  open.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("US-ONB-01 start with the first plant on Heute", () => {
  it("US-QS-18 · US-ONB-01 the introduction still shows on Heute: a new account starts with the first plant; no location and no light zone is asked or loaded", async () => {
    fakeServer(world());
    view();
    expect(
      await screen.findByRole("heading", { name: "Schritt 1 von 2: Deine erste Pflanze" }),
    ).toBeTruthy();
    expect(screen.getByText("Schritt 1 von 2: Art wählen")).toBeTruthy();
    expect(screen.queryByText(/Standort|Lichtzone/)).toBeNull();
    expect(paths()).not.toContain("/locations");
    expect(paths()).not.toContain("/light-zones");
  });

  it("US-QS-32 · SG-HEAD-01 while the guide shows, the hidden tasks do not claim the top bar: the guide's title is the one large title of Heute, in the content", async () => {
    fakeServer(world());
    renderInTopBar(
      <TodayIntro
        lookup={LOOKUP}
        api="http://api"
        token={token}
        onOpen={open}
        fallback={<p role="status">Heute wird geladen …</p>}
      >
        <PageHeader large title="Heute" />
      </TodayIntro>,
    );
    await screen.findByRole("heading", { name: "Schritt 1 von 2: Deine erste Pflanze" });
    expectLargeTitle("Heute");
    // The tasks' header is mounted in a hidden part, so it has no h1 of its own that a reader could reach.
    expect(document.querySelectorAll("[hidden] h1")).toHaveLength(1);
  });

  it("US-ONB-01 · NFR-13 · F-0334 the hits are announced politely, and no button waits with a reason line before a search", async () => {
    fakeServer(world());
    view();
    await screen.findByRole("heading", { name: "Schritt 1 von 2: Deine erste Pflanze" });
    // No disabled "Weiter" and no line about what it waits for: a tap on a suggestion goes on (F-0181, F-0334).
    expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
    expect(screen.queryByText("Wähle zuerst eine Art aus den Treffern.")).toBeNull();
    expect(document.getElementById("first-plant-next-hint")).toBeNull();
    await userEvent.type(await screen.findByLabelText("Art"), "Monstera");
    expect(await screen.findByText(/\d+ Treffer, wähle eine Art/)).toBeTruthy();
    expect(screen.queryByText("Wähle zuerst eine Art aus den Treffern.")).toBeNull();
  });

  it("US-ONB-01 · F-0181 a tap on a suggestion opens step 2 at once, with the species of the row", async () => {
    fakeServer(world());
    view();
    await pickSpecies();
    expect(
      await screen.findByRole("heading", { name: "Schritt 2 von 2: Pflanze sichern" }),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Art")).toBeNull();
    expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
  });

  it("US-QS-32 · US-ONB-01 step 2 shows 'Pflanze sichern' once, in the step line, and keeps one heading that takes the focus", async () => {
    fakeServer(world());
    view();
    await pickSpecies();
    const heading = await screen.findByRole("heading", {
      name: "Schritt 2 von 2: Pflanze sichern",
    });
    expect(screen.getAllByRole("heading", { name: /Pflanze sichern/ })).toEqual([heading]);
    expect(document.activeElement).toBe(heading);
    // The button "Pflanze sichern" is the action, not a name of the step.
    const shown = screen
      .getAllByText(/Pflanze sichern/)
      .filter((el) => !el.closest(".sr-only, button"));
    expect(shown.map((el) => el.textContent)).toEqual(["Schritt 2 von 2: Pflanze sichern"]);
  });

  it("US-ONB-01 · Q-119 picking a species prefills the light need from the species as a value to change, behind 'Mehr Angaben'", async () => {
    fakeServer(world());
    view();
    await pickSpecies();
    expect(screen.getByText("Schritt 2 von 2: Pflanze sichern")).toBeTruthy();
    const select = (await screen.findByLabelText("Lichtbedarf")) as HTMLSelectElement;
    expect(select.value).toBe("");
    expect(select.selectedOptions[0]?.textContent).toBe("Zone 2 (laut Art)");
    // The species names a value, so the step does not ask: the field sits in the closed group (Q-119).
    const group = screen.getByText("Mehr Angaben").closest("details");
    expect(group?.open).toBe(false);
    expect(group?.contains(select)).toBe(true);
    expect(screen.getByText("Von der Art übernommen.")).toBeTruthy();
  });

  it("US-ONB-01 saving creates the specimen of the species, derived light is not stored, and the next action is named", async () => {
    const w = world();
    fakeServer(w);
    view();
    await pickSpecies();
    await userEvent.click(await screen.findByRole("button", { name: "Pflanze sichern" }));
    expect(await screen.findByRole("heading", { name: /ist angelegt/ })).toBeTruthy();
    const created = w.writes.find((x) => x.path === "/specimens");
    expect(created?.body["speciesId"]).toBe("sp1");
    expect(created?.body).not.toHaveProperty("lightZoneId");
    expect(created?.body).not.toHaveProperty("locationId");
    await userEvent.click(screen.getByRole("button", { name: "Pflanze messen" }));
    expect(open).toHaveBeenCalledWith("collection");
  });

  it("US-ONB-01 a light need the keeper changed is sent as the specimen's own zone", async () => {
    const w = world();
    fakeServer(w);
    view();
    await pickSpecies();
    await userEvent.click(await screen.findByText("Mehr Angaben"));
    await userEvent.selectOptions(await screen.findByLabelText("Lichtbedarf"), "z4");
    await userEvent.click(screen.getByRole("button", { name: "Pflanze sichern" }));
    await screen.findByRole("heading", { name: /ist angelegt/ });
    expect(w.writes.find((x) => x.path === "/specimens")?.body["lightZoneId"]).toBe("z4");
  });

  it("US-ONB-01 · US-ONB-02 a new account without light zones gets the standard ones silently, nothing is shown as missing", async () => {
    const w = world({ zones: [] });
    fakeServer(w);
    view();
    await pickSpecies();
    const select = (await screen.findByLabelText("Lichtbedarf")) as HTMLSelectElement;
    await vi.waitFor(() =>
      expect(select.selectedOptions[0]?.textContent).toBe("Zone 2 (laut Art)"),
    );
    expect(w.writes.map((x) => x.path)).toContain("/light-zones/defaults");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-ONB-01 going back keeps what was entered: the search text stays and the suggestions come again, none of them marked as picked", async () => {
    fakeServer(world());
    view();
    await pickSpecies();
    await userEvent.click(await screen.findByRole("button", { name: "Zurück" }));
    expect(((await screen.findByLabelText("Art")) as HTMLInputElement).value).toBe("Monstera");
    const row = await screen.findByRole("button", { name: /Monstera deliciosa/ });
    expect(row.getAttribute("aria-pressed")).toBeNull();
  });

  it("US-ONB-01 a name without a hit offers the catalog instead of a dead end", async () => {
    fakeServer(world({ hits: [] }));
    view();
    await userEvent.type(await screen.findByLabelText("Art"), "Zzz");
    await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
    expect(open).toHaveBeenCalledWith("species");
  });

  it("US-ONB-01 · US-ACC-03 every step is named once: the focused heading says Schritt n von m, no live region repeats it, one h1", async () => {
    fakeServer(world());
    view();
    await pickSpecies();
    const heading = await screen.findByRole("heading", {
      name: "Schritt 2 von 2: Pflanze sichern",
    });
    expect(document.activeElement).toBe(heading);
    expect(liveRegionsSaying("Schritt")).toEqual([]);
    const marker = screen.getByText("Schritt 2 von 2: Pflanze sichern");
    expect(marker.className).toMatch(/rounded-full.*border/);
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Heute",
    ]);
  });

  it("US-QS-16 · US-ONB-01 skipping leaves the guide for Heute, with no card about locations or light zones, and the guide does not come back on its own", async () => {
    fakeServer(world({ zones: [] }));
    view();
    expect(tasksHidden()).toBe(true);
    await skipGuide();
    expect(await screen.findByRole("heading", { name: "Noch keine Pflanze" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/Standort|Lichtzone/)).toBeNull();
    cleanup();
    view();
    expect(await screen.findByRole("heading", { name: "Noch keine Pflanze" })).toBeTruthy();
    expect(screen.queryByLabelText("Art")).toBeNull();
  });

  it("US-ONB-07 · DM-ONB-03 ending the guide is stored for the account, not for the device", async () => {
    const w = world();
    fakeServer(w);
    view();
    await skipGuide();
    await vi.waitFor(() =>
      expect(w.writes).toContainEqual({
        method: "PUT",
        path: "/onboarding/hints/first_plant_guide",
        body: { state: "dismissed", timeZone: expect.any(String) },
      }),
    );
    expect(window.localStorage.length).toBe(0);
    cleanup();
    // another device of the same account: the guide stays ended
    view();
    expect(await screen.findByRole("heading", { name: "Noch keine Pflanze" })).toBeTruthy();
    expect(screen.queryByLabelText("Art")).toBeNull();
  });

  it("US-ONB-07 a guide that ended on another device does not come back here", async () => {
    fakeServer(world({ guideEnded: true }));
    view();
    expect(await screen.findByRole("heading", { name: "Noch keine Pflanze" })).toBeTruthy();
    expect(screen.queryByLabelText("Art")).toBeNull();
  });

  it("US-ONB-01 · US-QS-32 · SG-STATE-03 · P-10 an end of the guide that is not stored is shown in the error card with a retry, and the retry stores it: the guide does not come back unannounced (#1803)", async () => {
    const w = world({ failedDismissals: 1 });
    fakeServer(w);
    view();
    await skipGuide();
    // the guide is left in this visit, Heute shows, and the keeper is told that the end is not stored
    expect(await screen.findByRole("heading", { name: "Noch keine Pflanze" })).toBeTruthy();
    expect(screen.queryByLabelText("Art")).toBeNull();
    const notice = await screen.findByRole("alert");
    expect(notice.textContent).toContain("nicht gesichert");
    expect(notice.textContent).toContain("nicht erreichbar");
    expect(hasErrorMark(notice)).toBe(true);
    // the retry sends the end again; once it is stored the notice goes away
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await vi.waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(w.writes.filter((x) => x.path === "/onboarding/hints/first_plant_guide")).toHaveLength(
      2,
    );
    expect(w.guideEnded).toBe(true);
    cleanup();
    view();
    expect(await screen.findByRole("heading", { name: "Noch keine Pflanze" })).toBeTruthy();
    expect(screen.queryByLabelText("Art")).toBeNull();
  });

  it("US-QS-32 · SG-SHAPE-08 · I-09 the notice of an unstored end puts its content 12 px from the edge, as the hint card does", async () => {
    fakeServer(world({ failedDismissals: 1 }));
    view();
    await skipGuide();
    const box = await screen.findByRole("alert");
    const classes = box.className.split(" ");
    expect(classes).toContain("border");
    expect(classes).toContain("p-[calc(--spacing(3)-1px)]");
    expect(classes.filter((c) => /^p[xy]-/.test(c))).toEqual([]);
  });

  it("US-ONB-01 a returning keeper (all plants archived) gets Heute, not the flow (#291)", async () => {
    fakeServer(world({ archived: 2 }));
    view();
    expect(await screen.findByRole("heading", { name: "Noch keine Pflanze" })).toBeTruthy();
    expect(screen.queryByText(/Schritt 1 von/)).toBeNull();
    expect(screen.queryByLabelText("Art")).toBeNull();
  });
});

describe("US-QS-32 · F-0335 · SG-STATE-01 Heute without a single plant says that the first plant is missing", () => {
  const WORDS = "Aufgaben gibt es erst mit einer Pflanze.";

  it("US-QS-32 · F-0335 after 'Überspringen' Heute is titled 'Noch keine Pflanze', says why in one line and offers 'Pflanze anlegen'", async () => {
    fakeServer(world());
    view();
    await skipGuide();
    expect(await screen.findByRole("heading", { level: 1, name: "Heute" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Noch keine Pflanze" })).toBeTruthy();
    expect(screen.getByText(WORDS)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pflanze anlegen" })).toBeTruthy();
    // It does not say that nothing is due or missing: it does not know yet (P-08), and it offers one action (SG-STATE-01).
    expect(screen.queryByText(/steht nichts an|Keine Behandlung|keine Angabe fehlt/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Zur Sammlung" })).toBeNull();
  });

  it("US-QS-32 · F-0335 no tile, no summary and no task of the day show while there is no plant", async () => {
    fakeServer(world());
    view();
    await skipGuide();
    await screen.findByText(WORDS);
    expect(tasksHidden()).toBe(true);
  });

  it("US-QS-32 · F-0335 'Pflanze anlegen' opens step 1 of the introduction and the empty state goes", async () => {
    fakeServer(world({ guideEnded: true }));
    view();
    await userEvent.click(await screen.findByRole("button", { name: "Pflanze anlegen" }));
    expect(
      await screen.findByRole("heading", { name: "Schritt 1 von 2: Deine erste Pflanze" }),
    ).toBeTruthy();
    expect(screen.queryByText(WORDS)).toBeNull();
    expect(await screen.findByLabelText("Art")).toBeTruthy();
  });

  it("US-QS-32 · F-0335 leaving the reopened guide again lands on the same state, never on a blank page", async () => {
    fakeServer(world({ guideEnded: true }));
    view();
    await userEvent.click(await screen.findByRole("button", { name: "Pflanze anlegen" }));
    await skipGuide();
    expect(await screen.findByRole("heading", { name: "Noch keine Pflanze" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pflanze anlegen" })).toBeTruthy();
  });

  it("US-QS-32 · F-0335 a keeper whose plants are all archived has no plant either: 'Pflanze anlegen' opens the sheet of a new plant, not the introduction", async () => {
    fakeServer(world({ archived: 2 }));
    view();
    await userEvent.click(await screen.findByRole("button", { name: "Pflanze anlegen" }));
    expect(open).toHaveBeenCalledWith("addPlant");
    expect(screen.queryByText(/Schritt 1 von/)).toBeNull();
  });

  it("US-QS-32 · F-0335 with one plant Heute shows the tasks and no empty state", async () => {
    fakeServer(world({ cards: [{ id: "e1" }] }));
    view();
    expect(await tasksShown()).toBeTruthy();
    expect(screen.queryByText(WORDS)).toBeNull();
    expect(screen.queryByRole("heading", { name: "Noch keine Pflanze" })).toBeNull();
  });

  it("US-QS-32 · F-0335 · P-10 when the count cannot be read the tasks show, never an empty state that might be wrong", async () => {
    fakeServer(world());
    const serve = fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) =>
        new URL(String(url)).pathname === "/specimens/count" ? response(500, {}) : serve(url, init),
      ),
    );
    view();
    expect(await tasksShown()).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Noch keine Pflanze" })).toBeNull();
  });
});

const GUIDE_END = "/onboarding/hints/first_plant_guide";
const guideEnds = (w: World) => w.writes.filter((x) => x.path === GUIDE_END);

describe("US-ONB-01 · US-QS-32 · F-0333 · SG-FEED-03 'Überspringen' is one tap and can be taken back for 8 s", () => {
  const SKIPPED = "Einführung übersprungen";

  it("US-ONB-01 · F-0333 one tap on 'Überspringen' puts the line 'Einführung übersprungen' with 'Rückgängig' in place of the introduction, and nothing is stored yet", async () => {
    const w = world();
    fakeServer(w);
    view();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await userEvent.click(await screen.findByRole("button", { name: "Überspringen" }));
    expect(await screen.findByText(SKIPPED)).toBeTruthy();
    const undo = screen.getByRole("button", { name: "Rückgängig: Überspringen der Einführung" });
    // The introduction is out of the view and out of the accessibility tree (hidden, still mounted for the undo); the title of Heute stays.
    expect(screen.getByLabelText("Art").closest("[hidden]")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Überspringen" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Heute" })).toBeTruthy();
    // The undo takes the focus from the button it replaces, so it is not lost to the page (US-QS-32).
    expect(document.activeElement).toBe(undo);
    // Not yet stored: a close of the app inside the window leaves the account with its guide (P-10).
    await act(async () => {
      vi.advanceTimersByTime(UNDO_MS - 1000);
    });
    expect(guideEnds(w)).toEqual([]);
    expect(w.guideEnded).toBeUndefined();
    expect(screen.queryByRole("heading", { name: "Noch keine Pflanze" })).toBeNull();
  });

  it("US-ONB-01 · F-0333 when the 8 s have run out, the skip is stored once and Heute shows 'Noch keine Pflanze'", async () => {
    const w = world();
    fakeServer(w);
    view();
    await skipGuide();
    expect(await screen.findByRole("heading", { name: "Noch keine Pflanze" })).toBeTruthy();
    expect(screen.queryByText(SKIPPED)).toBeNull();
    await vi.waitFor(() => expect(guideEnds(w)).toHaveLength(1));
    expect(w.guideEnded).toBe(true);
  });

  it("US-ONB-01 · F-0333 'Rückgängig' gives back the step it left: the search, the suggestions and the focus on 'Überspringen', and nothing is ever stored", async () => {
    const w = world();
    fakeServer(w);
    view();
    await userEvent.type(await screen.findByLabelText("Art"), "Monstera");
    await screen.findByRole("button", { name: /Monstera deliciosa/ });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await userEvent.click(screen.getByRole("button", { name: "Überspringen" }));
    await userEvent.click(await screen.findByRole("button", { name: /Rückgängig/ }));
    expect(screen.queryByText(SKIPPED)).toBeNull();
    expect(((await screen.findByLabelText("Art")) as HTMLInputElement).value).toBe("Monstera");
    expect(screen.getByRole("button", { name: /Monstera deliciosa/ })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Überspringen" }));
    await act(async () => {
      vi.advanceTimersByTime(UNDO_MS * 2);
    });
    expect(guideEnds(w)).toEqual([]);
    expect(guideShown()).toBe(true);
    expect(tasksHidden()).toBe(true);
  });

  it("US-ONB-01 · F-0333 'Rückgängig' on step 2 returns to step 2 with its species, and the plant can still be saved", async () => {
    const w = world();
    fakeServer(w);
    view();
    await pickSpecies();
    await screen.findByRole("heading", { name: "Schritt 2 von 2: Pflanze sichern" });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await userEvent.click(screen.getByRole("button", { name: "Überspringen" }));
    await userEvent.click(await screen.findByRole("button", { name: /Rückgängig/ }));
    expect(
      await screen.findByRole("heading", { name: "Schritt 2 von 2: Pflanze sichern" }),
    ).toBeTruthy();
    expect(await screen.findByLabelText("Lichtbedarf")).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "Pflanze sichern" }));
    expect(await screen.findByRole("heading", { name: /ist angelegt/ })).toBeTruthy();
    expect(guideEnds(w)).toEqual([]);
  });

  it("US-ONB-01 · F-0333 leaving Heute inside the window stores the skip: it is not lost with the page", async () => {
    const w = world();
    fakeServer(w);
    view();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await userEvent.click(await screen.findByRole("button", { name: "Überspringen" }));
    await screen.findByText(SKIPPED);
    expect(guideEnds(w)).toEqual([]);
    cleanup();
    await vi.waitFor(() => expect(guideEnds(w)).toHaveLength(1));
  });

  it("US-ONB-01 · F-0333 the first-plant step stays reachable from Heute after the skip: 'Pflanze anlegen' opens the species step, and a tap on a suggestion goes to step 2", async () => {
    fakeServer(world());
    view();
    await skipGuide();
    await userEvent.click(await screen.findByRole("button", { name: "Pflanze anlegen" }));
    expect(
      await screen.findByRole("heading", { name: "Schritt 1 von 2: Deine erste Pflanze" }),
    ).toBeTruthy();
    await pickSpecies();
    expect(
      await screen.findByRole("heading", { name: "Schritt 2 von 2: Pflanze sichern" }),
    ).toBeTruthy();
  });
});

async function saveFirstPlant() {
  await pickSpecies();
  await userEvent.click(await screen.findByRole("button", { name: "Pflanze sichern" }));
  await screen.findByRole("heading", { name: /ist angelegt/ });
}

describe("US-ONB-02 places and light come later, with defaults", () => {
  it("US-ONB-02 a new account gets the location Zuhause from the start, nothing is asked before the plant", async () => {
    const w = world({ zones: [] });
    fakeServer(w);
    view();
    await pickSpecies();
    await screen.findByLabelText("Lichtbedarf");
    await vi.waitFor(() => expect(w.writes.map((x) => x.path)).toContain("/locations/defaults"));

    expect(screen.queryByText("Wo steht sie?")).toBeNull();
  });

  it("US-ONB-02 an account that already has a location gets no second one", async () => {
    const w = world({
      locations: [{ id: "l9", name: "Balkon", lightZoneId: "z4", kind: "outdoor" }],
    });
    fakeServer(w);
    view();
    await saveFirstPlant();
    expect(w.writes.map((x) => x.path)).not.toContain("/locations/defaults");
  });

  it("US-ONB-02 after saving, one question 'Wo steht sie?' sets the location of the plant", async () => {
    const w = world();
    fakeServer(w);
    view();
    await saveFirstPlant();
    expect(await screen.findByText(/Wo steht sie\?/)).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText("Licht bei Zuhause"), "z3");
    await userEvent.click(screen.getByRole("button", { name: "Standort übernehmen" }));
    await vi.waitFor(() =>
      expect(w.writes.find((x) => x.path === "/specimens/e1/location")?.body).toEqual({
        locationId: "l1",
      }),
    );
    expect(w.writes.find((x) => x.path === "/locations/l1")?.body).toMatchObject({
      lightZoneId: "z3",
    });
    expect(screen.queryByText(/Wo steht sie\?/)).toBeNull();
    expect(screen.getByRole("button", { name: "Pflanze messen" })).toBeTruthy();
    expect((await screen.findByRole("status")).textContent).toBe(
      "Standort gesichert: Zuhause, Zone 3.",
    );
  });

  it("US-ONB-02 · P-10 a location shows the light it brings before it is chosen and the save says it", async () => {
    const w = world({
      locations: [{ id: "l9", name: "Balkon", lightZoneId: "z4", kind: "outdoor" }],
    });
    fakeServer(w);
    view();
    await saveFirstPlant();
    expect(await screen.findByText("Balkon (Zone 4)")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Standort übernehmen" }));
    expect((await screen.findByRole("status")).textContent).toBe(
      "Standort gesichert: Balkon, Zone 4.",
    );
  });

  it("US-ONB-02 'Später' leaves the plant without a place, no error, the next action stays", async () => {
    const w = world();
    fakeServer(w);
    view();
    await saveFirstPlant();
    await userEvent.click(await screen.findByRole("button", { name: "Später" }));
    expect(w.writes.map((x) => x.path)).not.toContain("/specimens/e1/location");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/Wo steht sie\?/)).toBeNull();
    expect(screen.getByRole("button", { name: "Pflanze messen" })).toBeTruthy();
  });

  it("US-ONB-02 Heute shows no permanent card about missing locations or light zones", async () => {
    fakeServer(world({ zones: [], cards: [{ id: "e1" }] }));
    view();
    await tasksShown();
    expect(screen.queryByText(/noch keinen Standort|keine Lichtzonen/)).toBeNull();
  });
});

describe("US-ONB-03 the style question after the first plant", () => {
  const ask = () => world({ style: { style: "few", chosen: false } });

  it("US-ONB-03 it is not asked before the plant is saved", async () => {
    fakeServer(ask());
    view();
    await pickSpecies();
    expect(screen.queryByText("Wie nutzt du die App?")).toBeNull();
    expect(paths()).not.toContain("/onboarding/style");
  });

  it("US-ONB-03 after saving and answering the place, one question with two answers, no level or rank", async () => {
    fakeServer(ask());
    view();
    await saveFirstPlant();
    await userEvent.click(await screen.findByRole("button", { name: "Später" }));
    expect(
      await screen.findByRole("button", { name: "Ich pflege ein paar Pflanzen" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ich verwalte viel, zeig mir alles" })).toBeTruthy();
    expect(screen.queryByText(/Level|Rang|Stufe/i)).toBeNull();
  });

  it("US-ONB-03 an answer is stored once; 'Später' on the question stores few", async () => {
    const w = ask();
    fakeServer(w);
    view();
    await saveFirstPlant();
    await userEvent.click(await screen.findByRole("button", { name: "Später" }));
    await userEvent.click(await screen.findByRole("button", { name: /zeig mir alles/ }));
    await vi.waitFor(() =>
      expect(w.writes.find((x) => x.path === "/onboarding/style")?.body).toMatchObject({
        style: "many",
      }),
    );
    expect(screen.queryByText("Wie nutzt du die App?")).toBeNull();
    expect(screen.getByRole("button", { name: "Pflanze messen" })).toBeTruthy();
    expect(await screen.findByText("Alles ist jetzt offen.")).toBeTruthy();
  });

  it("US-ONB-03 an account that already answered (or an existing one with many) is not asked", async () => {
    fakeServer(world({ style: { style: "many", chosen: true } }));
    view();
    await saveFirstPlant();
    await userEvent.click(await screen.findByRole("button", { name: "Später" }));
    await vi.waitFor(() => expect(paths()).toContain("/onboarding/style"));
    expect(screen.queryByText("Wie nutzt du die App?")).toBeNull();
  });
});

describe("US-ONB-07 calm hints on Heute", () => {
  it("US-QS-18 · US-ONB-07 the introduction still shows on Heute: a due function note is a short note without modal, recorded as shown, and 'Hinweis schließen' dismisses it for good", async () => {
    const w = world({ cards: [{ id: "e1" }], hint: "function_unlocked" });
    fakeServer(w);
    view();
    const note = await screen.findByRole("status", { name: "Hinweis" });
    expect(note.textContent).toBe(FUNCTION_NOTE);
    expect(screen.queryByRole("dialog")).toBeNull();
    await vi.waitFor(() =>
      expect(w.writes.map((x) => `${x.path}:${String(x.body["state"])}`)).toContain(
        "/onboarding/hints/function_unlocked:shown",
      ),
    );
    // looking for something is never held back: the tasks stay, the note comes after them
    const tasks = screen.getByText("Aufgaben des Tages");
    expect(tasks.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Hinweis schließen" }));
    await vi.waitFor(() => expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull());
    expect(w.writes.map((x) => `${x.path}:${String(x.body["state"])}`)).toContain(
      "/onboarding/hints/function_unlocked:dismissed",
    );
  });

  it("US-QS-32 · SG-ONB-02 Heute shows no hint above its tasks or its title for first_plant_saved: that hint now stands under Messen in the plant layer", async () => {
    const w = world({ cards: [{ id: "e1" }], hint: "first_plant_saved" });
    fakeServer(w);
    view();
    expect(await tasksShown()).toBeTruthy();
    await settle();
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
    expect(w.writes.map((x) => `${x.path}:${String(x.body["state"])}`)).not.toContain(
      "/onboarding/hints/first_plant_saved:shown",
    );
  });

  it("US-QS-32 · US-ONB-07 Heute asks only for the function occasion: the plant occasions are not on its list", async () => {
    const w = world({ cards: [{ id: "e1" }] });
    fakeServer(w);
    const asked = vi.fn();
    const serve = fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        const u = new URL(String(url));
        if (u.pathname === "/onboarding/hints") asked(u.searchParams.get("applicable"));
        return serve(url, init);
      }),
    );
    view();
    await tasksShown();
    await vi.waitFor(() => expect(asked).toHaveBeenCalled());
    const list = String(asked.mock.calls[0]?.[0] ?? "");
    expect(list).not.toContain("first_plant_saved");
    expect(list).not.toContain("plant_without_place");
    expect(list).not.toContain("first_measurement");
  });

  it("US-QS-32 · US-ONB-07 the function note is the last thing on Heute, after the tiles, and it still shows when nothing is locked any more", async () => {
    const w = world({ cards: [{ id: "e1" }], hint: "function_unlocked" });
    fakeServer(w);
    render(
      <MemoryRouter>
        <TodayIntro
          lookup={LOOKUP}
          api="http://api"
          token={token}
          onOpen={open}
          fallback={<p role="status">Heute wird geladen …</p>}
        >
          {/* The tiles of the day (the locked-functions tile is one of them only while something is locked). */}
          <ul aria-label="Kacheln">
            <li>Behandlungen</li>
          </ul>
          <p>Aufgaben des Tages</p>
        </TodayIntro>
      </MemoryRouter>,
    );
    const note = await screen.findByRole("status", { name: "Hinweis" });
    const tiles = screen.getByRole("list", { name: "Kacheln" });
    expect(tiles.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note.nextElementSibling).toBeNull();
    expect(note.parentElement?.lastElementChild).toBe(note);
  });

  it("US-ONB-07 the tasks that load hidden decide nothing: an answer that comes late still brings the note with the tasks (issue 3275)", async () => {
    fakeServer(world({ cards: [{ id: "e1" }], hint: "function_unlocked" }));
    const release = holdPath("/onboarding/hints");
    view();
    await settle();
    expect(tasksHidden()).toBe(true);
    release();
    expect(await screen.findByRole("status", { name: "Hinweis" })).toBeTruthy();
    expect(tasksHidden()).toBe(false);
  });

  it("US-QS-32 · SG-COPY-02 the function note names its place in a link to 'Was die App kann'", async () => {
    fakeServer(world({ cards: [{ id: "e1" }], hint: "function_unlocked" }));
    view();
    const link = await screen.findByRole("link", { name: "„Was die App kann“" });
    expect(link.getAttribute("href")).toBe("/account/functions");
    expect((await screen.findByRole("status", { name: "Hinweis" })).textContent).toBe(
      FUNCTION_NOTE,
    );
  });

  it("US-ONB-07 no hint is due (dismissed, expired, calm mode or style many): no note", async () => {
    fakeServer(world({ cards: [{ id: "e1" }], hint: null }));
    view();
    await tasksShown();
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
  });

  it("US-ONB-07 a hint that cannot be saved stays and says so, nothing disappears silently (P-10)", async () => {
    const w = world({ cards: [{ id: "e1" }], hint: "function_unlocked" });
    fakeServer(w);
    view();
    await screen.findByRole("status", { name: "Hinweis" });
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => response(500, { error: { code: "server.error" } })),
    );
    await userEvent.click(screen.getByRole("button", { name: "Hinweis schließen" }));
    expect((await screen.findByRole("alert")).textContent).toContain("nicht sichern");
    expect(screen.getByRole("status", { name: "Hinweis" })).toBeTruthy();
  });

  const PRESSURE = /Level|Rang|Stufe|nur noch|schnell/i;

  it("US-ONB-07 · SG-COPY-05 an ordinary hint is about 35 characters and names no level, rank or pressure", () => {
    for (const text of [
      hintTable.firstPlantSaved,
      hintTable.firstMeasurement,
      hintTable.achievementsFirstPlant,
      whereTable.where,
      FUNCTION_NOTE,
    ]) {
      expect(text.length, text).toBeLessThanOrEqual(HINT_MAX_CHARS);
      expect(text).not.toMatch(PRESSURE);
    }
  });

  it("US-ONB-07 · US-ENT-01 · US-TAU-02 the gesture notes have at most 12 words and name no level, rank or pressure", () => {
    // The name of a button is one word ("Kein Interesse"), as it is one thing the keeper looks for (US-ENT-01, US-TAU-02).
    const buttons = ["Kein Interesse", "Wünschen", "Ablehnen", "Anfragen"];
    const words = (text: string) =>
      buttons.reduce((rest, name) => rest.replace(name, "Knopf"), text).split(/\s+/).length;
    for (const text of [
      hintTable.deckGestures,
      hintTable.deckGesturesShort,
      hintTable.matchGestures,
      hintTable.matchGesturesShort,
    ]) {
      expect(words(text)).toBeLessThanOrEqual(GESTURE_HINT_MAX_WORDS);
      expect(text).not.toMatch(PRESSURE);
    }
  });

  it("US-ONB-01 · SG-COPY-05 the step hints of the first plant are about 35 characters; three longer ones are open (#3527)", () => {
    const tooLong = [
      speciesTable.help,
      saveTable.hintTaken,
      saveTable.hintNone,
      createdTable.howItGrows,
    ].filter((text) => text.length > HINT_MAX_CHARS);
    expect(tooLong).toEqual([speciesTable.help, saveTable.hintNone, createdTable.howItGrows]);
  });
});

describe("US-QS-16 · US-ACC-03 the onboarding parts of Heute", () => {
  it("US-QS-16 · US-ACC-03 with a plant Heute shows the tasks, without hints about setup", async () => {
    fakeServer(world({ zones: [], cards: [{ id: "e1" }] }));
    view();
    expect(await tasksShown()).toBeTruthy();
    expect(screen.queryByLabelText("Hinweise zur Einrichtung")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Start" })).toBeNull();
  });

  it("US-ACC-03 Heute counts the specimens with the count route, it does not load the card list", async () => {
    fakeServer(world({ cards: [{ id: "e1" }] }));
    view();
    await tasksShown();
    expect(paths()).toContain("/specimens/count");
    expect(paths()).not.toContain("/specimens/cards");
  });

  it("US-QS-32 · issue 2230 a keeper with plants waits for the hints before the tasks show, so a notice never lands above them later", async () => {
    fakeServer(
      world({ zones: [], cards: [{ id: "e1" }], hint: "function_unlocked", guideEnded: true }),
    );
    const release = holdPath("/onboarding/hints");
    view();
    await vi.waitFor(() => expect(paths()).toContain("/onboarding/hints"));
    expect(tasksHidden()).toBe(true);
    release();
    expect(await tasksShown()).toBeTruthy();
    expect((await screen.findByRole("status", { name: "Hinweis" })).textContent).toBe(
      FUNCTION_NOTE,
    );
  });

  it("US-QS-32 · issue 2230 · P-10 a keeper whose hints cannot be asked still sees the tasks: the answer ends as failed", async () => {
    fakeServer(world({ zones: [], cards: [{ id: "e1" }] }));
    // The sign-in is lost right after the count answered: the token of the hints cannot be read.
    let countAnswered = false;
    const serve = fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        if (new URL(String(url)).pathname === "/specimens/count") countAnswered = true;
        return serve(url, init);
      }),
    );
    const lost = async () => {
      if (countAnswered) throw new Error("sign-in lost");
      return "tok";
    };
    render(
      <MemoryRouter>
        <TodayIntro
          lookup={LOOKUP}
          api="http://api"
          token={lost}
          onOpen={open}
          fallback={<p role="status">Heute wird geladen …</p>}
        >
          <p>Aufgaben des Tages</p>
        </TodayIntro>
      </MemoryRouter>,
    );
    expect(await tasksShown()).toBeTruthy();
  });

  it("US-QS-16 when the count is not there the tasks still show, Heute is never blank", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } }),
      ),
    );
    view();
    expect(await tasksShown()).toBeTruthy();
  });
});

describe("NFR-12 Heute does not wait for the count before its tasks load", () => {
  it("NFR-12 the tasks request while the count is still on its way, and show with their data once the count decides", async () => {
    fakeServer(world({ cards: [{ id: "e1" }] }));
    const serve = fetch;
    const order: string[] = [];
    let release!: () => void;
    const counted = new Promise<void>((done) => (release = done));
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        const path = new URL(String(url)).pathname;
        order.push(`request ${path}`);
        if (path === "/specimens/count") {
          await counted;
          order.push("count answered");
        }
        return serve(url, init);
      }),
    );
    // A task that asks for its data on its own, as the real tasks do.
    function Task() {
      useEffect(() => void fetch("http://api/today"), []);
      return <p>Aufgaben des Tages</p>;
    }
    render(
      <MemoryRouter>
        <TodayIntro
          lookup={LOOKUP}
          api="http://api"
          token={token}
          onOpen={open}
          fallback={<p role="status">Heute wird geladen …</p>}
        >
          <Task />
        </TodayIntro>
      </MemoryRouter>,
    );
    await vi.waitFor(() => expect(order).toContain("request /today"));
    expect(tasksHidden()).toBe(true);
    release();
    expect(await tasksShown()).toBeTruthy();
    expect(order.indexOf("request /today")).toBeLessThan(order.indexOf("count answered"));
  });
});

/** Holds the answer of one endpoint until the returned `release` is called; every other request runs as before. */
function holdPath(path: string) {
  const serve = fetch;
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      if (new URL(String(url)).pathname === path) await held;
      return serve(url, init);
    }),
  );
  return release;
}

/** Answers one endpoint with a server error; every other request runs as before. */
function failPath(path: string) {
  const serve = fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) =>
      new URL(String(url)).pathname === path
        ? response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } })
        : serve(url, init),
    ),
  );
}

/** Heute as the app mounts it. A visit ends when the keeper goes elsewhere (`elsewhere`), which unmounts the intro. */
const heute = () => (
  <MemoryRouter>
    <TodayIntro
      lookup={LOOKUP}
      api="http://api"
      token={token}
      onOpen={open}
      fallback={<p role="status">Heute wird geladen …</p>}
    >
      <p>Aufgaben des Tages</p>
    </TodayIntro>
  </MemoryRouter>
);
const elsewhere = () => <p>Einstellungen</p>;
/** Asks the "today" queries again, as a write elsewhere does (`useInvalidate`; the counts are part of them). */
function AskAgain() {
  const again = useInvalidate(["today"]);
  return (
    <button type="button" onClick={again}>
      Neu laden
    </button>
  );
}
const guideShown = () => screen.queryByRole("heading", { name: /Schritt 1 von 2/ }) !== null;
/** Lets the answers that are already on their way be read and drawn. */
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 20)));
const FIRST_GUIDE = { name: "Schritt 1 von 2: Deine erste Pflanze" };

describe("US-ONB-01 · #1795 the guide follows the plants of the account, not a copy of an earlier visit", () => {
  it("US-ONB-01 an account with one plant shows no first-plant guide on Heute (#1795)", async () => {
    fakeServer(world({ cards: [{ id: "e1" }] }));
    render(heute());
    expect(await tasksShown()).toBeTruthy();
    await settle();
    expect(guideShown()).toBe(false);
    expect(screen.queryByLabelText("Art")).toBeNull();
  });

  it("US-ONB-01 an account without a plant shows the first-plant guide on Heute (#1795)", async () => {
    fakeServer(world());
    render(heute());
    expect(await screen.findByRole("heading", FIRST_GUIDE)).toBeTruthy();
  });

  it("US-ONB-01 a plant saved in the guide does not bring the guide back on the next visit, while the count is checked again (#1795)", async () => {
    const w = world();
    fakeServer(w);
    const visit = render(heute());
    await screen.findByRole("heading", FIRST_GUIDE);
    await saveFirstPlant();
    // The plant exists on the server, but the copy of the count from the first visit still says "no plant".
    w.cards.push({ id: "e1" });
    visit.rerender(elsewhere());
    const release = holdPath("/specimens/count");
    visit.rerender(heute());
    await settle();
    expect(guideShown()).toBe(false);
    release();
    expect(await tasksShown()).toBeTruthy();
    await settle();
    expect(guideShown()).toBe(false);
  });

  it("US-ONB-01 a count that fails on the next visit does not show the guide for an account with a plant (#1795)", async () => {
    const w = world();
    fakeServer(w);
    const visit = render(heute());
    await screen.findByRole("heading", FIRST_GUIDE);
    await saveFirstPlant();
    w.cards.push({ id: "e1" });
    visit.rerender(elsewhere());
    failPath("/specimens/count");
    visit.rerender(heute());
    await settle();
    expect(guideShown()).toBe(false);
    expect(await tasksShown()).toBeTruthy();
  });

  it("US-ONB-01 a new account that comes back to Heute still gets the guide once its count confirms it (#1795)", async () => {
    fakeServer(world());
    const visit = render(heute());
    await screen.findByRole("heading", FIRST_GUIDE);
    visit.rerender(elsewhere());
    visit.rerender(heute());
    expect(await screen.findByRole("heading", FIRST_GUIDE)).toBeTruthy();
  });

  it("US-ONB-01 a refresh of the count while the guide is open keeps the guide and what was typed (#1795)", async () => {
    const w = world();
    fakeServer(w);
    render(
      <>
        {heute()}
        <AskAgain />
      </>,
    );
    await userEvent.type(await screen.findByLabelText("Art"), "Monstera");
    const release = holdPath("/specimens/count");
    await userEvent.click(screen.getByRole("button", { name: "Neu laden" }));
    // The count is asked again while the guide is open (the hold records the request after the stub).
    await vi.waitFor(() => expect(paths()).toContain("/specimens/count"));
    await settle();
    const typed = () => (screen.getByLabelText("Art") as HTMLInputElement).value;
    expect(typed()).toBe("Monstera");
    release();
    await settle();
    expect(typed()).toBe("Monstera");
    expect(guideShown()).toBe(true);
  });
});
