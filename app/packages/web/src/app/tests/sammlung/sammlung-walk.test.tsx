// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { ARCHIVE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { CollectionArea } from "../../destinations/collection-area/collection-area";
import { EMPTY_DISTRIBUTION } from "../../../collection/insights/distribution-test-helpers";
import { answerCardRead } from "../../../collection/specimens/tests/cards-fake";
import "../../../collection/specimens/tests/plants-test-helpers";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const card = (id: string, location: string | null): SpecimenCard => ({
  id,
  name: `Pflanze ${id}`,
  speciesId: "a1",
  marker: null,
  speciesName: "Bogenhanf",
  status: "plant" as const,
  location,
  lightZone: null,
  lightZoneSource: null,
  lightNeedUnknown: false,
  caughtAt: "2026-10-03",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  provenance: null,
  moreTreatments: 0,
});
const CARDS = [
  card("1", "Wohnzimmer"),
  card("2", "Flur"),
  card("3", "Wohnzimmer"),
  card("4", null),
];

const phaseRow = (id: string, phase: "dormancy" | "growth", locationId: string | null) => ({
  specimenId: id,
  name: `Pflanze ${id}`,
  marker: null,
  speciesName: "Bogenhanf",
  speciesId: "a1",
  phase,
  locationId,
  targetLocationId: null,
  nextChange: { date: "2027-03-16", phase: "growth", days: 120 },
  photo: null,
});
/** Out of the order of the phases: the list shows "Ruhe" (1, 3) before "Wachstum" (2). */
const PHASES = [
  phaseRow("2", "growth", "s1"),
  phaseRow("1", "dormancy", "s1"),
  phaseRow("3", "dormancy", null),
];

const archived = (id: string, name: string) => ({
  id,
  name,
  speciesName: "Birkenfeige",
  caughtAt: "2026-01-05",
  archivedAt: "2026-10-02",
  archivedReason: "eingegangen",
});
const ARCHIVED = [archived("8", "Alte Yucca"), archived("9", "Alter Ficus")];

/**
 * A first page of only `limit` plants for every location and an end of the list that never comes near, so no further part
 * is asked for (FR-BES-23). The location `waiting` never answers.
 */
function stubParts(cards: readonly SpecimenCard[], limit: number, waiting?: string) {
  stubServer(cards);
  const whole = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      const location = u.searchParams.get("location");
      if (u.pathname === "/specimens/cards" && location !== null) {
        if (location === waiting) return new Promise<Response>(() => undefined);
        u.searchParams.set("limit", String(limit));
      }
      return whole(u, init);
    }),
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe = () => undefined;
      unobserve = () => undefined;
      disconnect = () => undefined;
    },
  );
}

function stubServer(cards: readonly SpecimenCard[] = CARDS) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const u = new URL(String(url));
      const own = answerCardRead(u, cards);
      if (own) return own;
      const path = u.pathname;
      if (path === "/locations")
        return response(200, {
          locations: [{ id: "s1", name: "Regal Süd", lightZoneId: null, kind: "indoor" }],
        });
      if (path === "/specimens/archived") return response(200, { archived: ARCHIVED });
      if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
      if (path === "/care-phases") return response(200, { phases: PHASES });
      if (path === "/light-zones") return response(200, { zones: [] });
      if (path === "/hints") return response(200, { hints: [] });
      return plantResponse(path) ?? response(404, {});
    }),
  );
}

/** The reads of one plant's page: no measurement, no watering, the repot planner off. */
function plantResponse(path: string) {
  const [, id, part] = /^\/specimens\/([^/]+)\/([a-z-]+)$/.exec(path) ?? [];
  if (part === "measurements")
    return response(200, {
      specimenId: id,
      growthMeasure: null,
      measurements: [],
      last: null,
      lastRating: null,
      growth: { count: 0, ratePerYear: null, trend: null, signal: null },
    });
  if (part === "repot-plan")
    return response(200, {
      specimenId: id,
      status: "plant",
      hidden: true,
      equipmentOff: true,
      freePots: [],
      currentPot: null,
      lastRepot: null,
    });
  if (part === "watering") return response(200, { lastWateredOn: null });
  return undefined;
}

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AnnouncerProvider>
        <main id="inhalt">
          <RouteFocus titleOf={() => "Sammlung"} />
          <CollectionArea api="http://api" token={async () => "tok"} onSpeciesChoose={() => {}} />
        </main>
      </AnnouncerProvider>
    </MemoryRouter>,
  );

const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const next = () => screen.getByRole("button", { name: "Nächste Pflanze" });
const previous = () => screen.getByRole("button", { name: "Vorherige Pflanze" });
const atEnd = (control: HTMLElement) => control.getAttribute("aria-disabled") === "true";
const back = () => userEvent.click(screen.getByRole("button", { name: /^Zurück/ }));
const row = (name: string) =>
  screen.findByRole("link", { name: (n) => n === name || n.startsWith(`${name} `) });
const open = async (name: string) => {
  await userEvent.click(await row(name));
  await screen.findByRole("button", { name: "Nächste Pflanze" });
};
const focusedRow = async (name: string) => {
  const link = await row(name);
  await waitFor(() => expect(document.activeElement).toBe(link));
};

/** Steps to the end and gives the names of the pages, from the first of the order on. */
async function walkAll(): Promise<string[]> {
  while (!atEnd(previous())) await userEvent.click(previous());
  const seen = [title() ?? ""];
  while (!atEnd(next())) {
    await userEvent.click(next());
    seen.push(title() ?? "");
  }
  return seen;
}

beforeAll(async () => {
  Element.prototype.scrollIntoView ??= () => undefined;
  await Promise.all([
    import("../../../collection/collection-page/collection-page"),
    import("../../../care/phases/care-phases-page/care-phases-page"),
  ]);
}, 30_000);

beforeEach(() => {
  setViewportWidth(360);
  window.localStorage.clear();
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  stubServer();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// The whole area with its lazy pages renders here, which takes longer than a part of it.
describe(
  "US-QS-34 the plant page walks the list the keeper came from, in its order",
  { timeout: 20_000 },
  () => {
    it("US-QS-34 'Alle': one Back returns to the list and gives the row of the last shown plant the focus", async () => {
      renderAt("/collection?view=plants");
      await open("Pflanze 2");
      await userEvent.click(next());
      await userEvent.click(next());
      expect(title()).toContain("Pflanze 4");
      await back();
      await focusedRow("Pflanze 4");
    });

    it("US-QS-34 grouped by location: the sections in their order, the unknown place last", async () => {
      renderAt("/collection?view=plants&group=location");
      await waitFor(() =>
        expect(screen.getAllByRole("link", { name: /^Pflanze / })).toHaveLength(4),
      );
      await open("Pflanze 1");
      const seen = await walkAll();
      expect(seen.map((name) => /Pflanze \d/.exec(name)?.[0])).toEqual([
        "Pflanze 2",
        "Pflanze 1",
        "Pflanze 3",
        "Pflanze 4",
      ]);
      await back();
      await focusedRow("Pflanze 4");
    });

    it("US-QS-34 grouped by care phase: phase by phase, and one Back focuses the row", async () => {
      renderAt("/collection?view=plants&group=phase");
      await open("Pflanze 3");
      const seen = await walkAll();
      expect(seen.map((name) => /Pflanze \d/.exec(name)?.[0])).toEqual([
        "Pflanze 1",
        "Pflanze 3",
        "Pflanze 2",
      ]);
      await back();
      await focusedRow("Pflanze 2");
    });

    it("US-QS-34 'Standort setzen' of a phase row opens a page that walks the same order", async () => {
      renderAt("/collection?view=plants&group=phase");
      await userEvent.click(
        await screen.findByRole("button", { name: "Standort setzen: Pflanze 3" }),
      );
      await screen.findByRole("button", { name: "Vorherige Pflanze" });
      await userEvent.click(previous());
      expect(title()).toContain("Pflanze 1");
      expect(atEnd(previous())).toBe(true);
    });

    it("US-QS-34 the archive: the archived pages in its order, and Back focuses the row", async () => {
      renderAt(ARCHIVE_PATH);
      await userEvent.click(await row("Alte Yucca"));
      await screen.findByRole("button", { name: "Nächste Pflanze" });
      expect(atEnd(previous())).toBe(true);
      await userEvent.click(next());
      expect(title()).toContain("Alter Ficus");
      expect(atEnd(next())).toBe(true);
      await back();
      await focusedRow("Alter Ficus");
    });

    it("US-QS-34 a step never jumps over a plant that is not loaded: such a location ends the walk", async () => {
      // "Flur" holds 2, 5 and 6, of which only 2 and 5 are there.
      stubParts([...CARDS, card("5", "Flur"), card("6", "Flur")], 2);
      renderAt("/collection?view=plants&group=location");
      // The plants after the gap keep their walk; the first of them has none before it.
      await open("Pflanze 1");
      expect(atEnd(previous())).toBe(true);
      await userEvent.click(next());
      await userEvent.click(next());
      expect(title()).toContain("Pflanze 4");
      expect(atEnd(next())).toBe(true);
      await back();
      // Before the gap the walk ends at the last loaded plant of the location.
      await open("Pflanze 2");
      expect(atEnd(previous())).toBe(true);
      await userEvent.click(next());
      expect(title()).toContain("Pflanze 5");
      expect(atEnd(next())).toBe(true);
    });

    it("US-QS-34 a location that still loads ends the walk too", async () => {
      stubParts(CARDS, 100, "Wohnzimmer");
      renderAt("/collection?view=plants&group=location");
      await open("Pflanze 2");
      expect(atEnd(next())).toBe(true);
    });
  },
);
