// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_DISTRIBUTION } from "../../../collection/insights/distribution-test-helpers";
import { answerCardRead } from "../../../collection/specimens/tests/cards-fake";
import { pokedexReadAnswer } from "../../../pokedex/pokedex-page/pokedex-reads-fake";
import { AnnouncerProvider } from "../../../shared/platform/announcer/announcer";
import { candidate, list } from "../../../wishlist/wishlist-page/wishlist-page.test-helpers";
import { CollectionArea } from "../../destinations/collection-area/collection-area";

// The real modes of the Sammlung against a fake server (US-QS-32, SG-LIST-08, SG-HEAD-05, SG-FEED-05, issues 3070, 2961,
// 1871): the count of a list stands in the heading of that list and never under the title, so the switch is the first thing
// under the title in every state and keeps its place from the first paint to the loaded view; the one add action of every
// view stands last in the top bar.

// ---- The fake account and server ----

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const card = (id: string, name: string) => ({
  id,
  name,
  speciesId: "a1",
  marker: null,
  speciesName: name,
  status: "plant" as const,
  location: null,
  lightZone: null,
  lightZoneSource: null,
  lightNeedUnknown: false,
  caughtAt: "2026-10-03",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  moreTreatments: 0,
  provenance: null,
});

const phaseRow = (specimenId: string, name: string, phase: "dormancy" | "growth") => ({
  specimenId,
  name,
  speciesId: "a1",
  phase,
  locationId: null,
  targetLocationId: null,
  nextChange: { date: "2027-03-16", phase: "growth", days: 120 },
});

const caughtSpecies = (species: string, id: string) => ({
  species,
  speciesId: id,
  genus: species.split(" ")[0],
  chips: [],
  specimenCount: 1,
  caughtDate: { date: "2026-01-01", source: "caught_at" },
  germanName: null,
  familyLatin: null,
  familyGerman: null,
  genusSpeciesCount: null,
  source: null,
});

const comparisonRow = (speciesId: string, speciesName: string) => ({
  speciesId,
  speciesName,
  botanicalName: speciesName,
  familyGerman: null,
  familyLatin: null,
  zone: { id: "z2", name: "Zone 2", luxCeiling: 1, ppfd: 1, sortOrder: 1, daylight: false },
  wateringHint: null,
  substrate: null,
  pruning: null,
  successCriteria: null,
  difficulty: 1,
});

const device = {
  id: "e1",
  type: "Other",
  name: "Gießkanne",
  status: "active",
  manufacturer: null,
  model: null,
  productId: null,
  priceEur: null,
  boughtAt: null,
  note: null,
  lightZoneId: null,
  inOperationSince: null,
  checkIntervalDays: null,
  lastCheckedOn: null,
  lifetimeValue: null,
  lifetimeSource: null,
  supply: null,
  agentLink: null,
  assignedSpecimenId: null,
  assignedLocationId: null,
  diameterCm: null,
  heightCm: null,
  material: null,
  drainage: null,
};

const emptyHint = { text: "Keine offenen Kandidaten.", nextAction: "Erfasse einen Wunsch." };

/** What the server holds: two plants, two species, two wishes and one device, or nothing. */
function accountOf(filled: boolean) {
  const cards = filled ? [card("e1", "Bogenhanf"), card("e2", "Efeutute")] : [];
  const caught = filled
    ? [caughtSpecies("Dracaena trifasciata", "a1"), caughtSpecies("Epipremnum aureum", "a2")]
    : [];
  return {
    cards,
    phases: filled
      ? [phaseRow("e1", "Bogenhanf", "dormancy"), phaseRow("e2", "Efeutute", "growth")]
      : [],
    caught,
    rows: filled ? [comparisonRow("a1", "Bogenhanf"), comparisonRow("a2", "Efeutute")] : [],
    wishes: filled
      ? list([candidate(), candidate({ id: "w2", name: "Ficus", title: "Ficus" })])
      : list([], {}, emptyHint),
    equipment: filled ? [device] : [],
  };
}

function answer(account: ReturnType<typeof accountOf>, url: URL): Response | Promise<Response> {
  const path = url.pathname;
  const pokedex = pokedexReadAnswer(path, account.caught);
  if (pokedex !== undefined) return response(200, pokedex);
  const cards = answerCardRead(url, account.cards);
  if (cards) return cards;
  const answers: Record<string, unknown> = {
    "/locations": { locations: [] },
    "/care-phases": { phases: account.phases },
    "/specimens/archived": { archived: [] },
    "/specimens/distribution": EMPTY_DISTRIBUTION,
    "/specimens/difficulty": { rows: account.rows },
    "/wishes/candidates": account.wishes,
    "/wishes/bought": { bought: [], hint: { text: "Nichts gekauft.", nextAction: "x" } },
    "/wishes/discarded": { discarded: [], hint: { text: "Nichts verworfen.", nextAction: "x" } },
    "/equipment": { equipment: account.equipment },
    "/equipment/zones": { zones: [], unassigned: [] },
    "/equipment/lamps": { limit: null, lamps: [] },
    "/equipment/sensors": { sensors: [], specimens: [], locations: [] },
    "/equipment/needs": { needs: [] },
    "/equipment/recommendations": { recommendations: [] },
    "/equipment/wishes": { open: [], bought: [], discarded: [] },
    "/equipment/sharing": { shared: [] },
  };
  return response(200, answers[path] ?? {});
}

/** A server that answers for the account; while `down` it fails every request. */
function stubServer(filled: boolean) {
  const state = { down: false };
  const account = accountOf(filled);
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) =>
      state.down ? response(500, {}) : answer(account, new URL(String(url))),
    ),
  );
  return state;
}

// ---- What the tests do and expect on the screen ----

const renderAt = (path: string, onAdd: () => void = () => {}) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AnnouncerProvider>
        <CollectionArea api="http://api" token={async () => "tok"} onSpeciesChoose={onAdd} />
      </AnnouncerProvider>
    </MemoryRouter>,
  );

const switcher = () => screen.getByRole("group", { name: "Ansicht der Sammlung" });

/** Nothing stands between the title and the switch: the switch is the first thing of the column under the title row. */
function expectSwitchRightUnderTitle() {
  const column = document.querySelector("[data-title-row]")?.nextElementSibling;
  expect(column?.firstElementChild?.contains(switcher())).toBe(true);
}

/** A no-break space between a number and its noun reads as a space (SG-TYPE-07). */
const spaced = (text: string) => text.replaceAll(/\s/g, " ");

const COUNTED = /\b(\d+)\s(Pflanzen|Arten|Wünsche)\b/;

/** The list's heading holds the count, it stands below the switch and no other text repeats it. */
async function expectHeading(name: string) {
  const heading = await screen.findByRole("heading", { name: (found) => spaced(found) === name });
  expect(
    switcher().compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  const [, number] = /· (\d+)/.exec(name) ?? [];
  expect(screen.getAllByText((text) => COUNTED.exec(text)?.[1] === number)).toHaveLength(1);
}

/** The devices show their count in the row "Geräte" of the list (US-EQU-01), not under the title. */
async function expectDeviceCount() {
  const row = await screen.findByRole("button", { name: /^Geräte\s*1\sGerät/ });
  expect(switcher().compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getAllByText(/^1\sGerät$/)).toHaveLength(1);
}

/** The buttons of the title row in their order: the trailing actions of the bar (SG-HEAD-05). */
const barButtons = () =>
  within(document.querySelector<HTMLElement>("[data-title-row]") as HTMLElement).queryAllByRole(
    "button",
  );

/** The accessible names of those buttons, in their order. */
const barNames = () =>
  barButtons().map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim() ?? "");

/** The expected buttons of the bar: the menu where the view has one and the "+" after it. */
const barOf = (menu: string | null, add: string | null) => [menu, add].filter((n) => n !== null);

const disabled = (button: HTMLElement | undefined) =>
  button?.hasAttribute("disabled") === true || button?.getAttribute("aria-disabled") === "true";

/** The modes are lazy parts of the app; loading them first keeps the waits of a test to the data (issue 444). */
beforeAll(async () => {
  await Promise.all([
    import("../../../collection/collection-page/collection-page"),
    import("../../../pokedex/pokedex-page/pokedex-page"),
    import("../../../wishlist/wishlist-page/wishlist-page"),
    import("../../../collection/other-pages/difficulty-page/difficulty-page"),
    import("../../../care/phases/care-phases-page/care-phases-page"),
    import("../../../equipment/equipment-page/equipment-page"),
  ]);
}, 30_000);

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---- The count ----

type ViewCase = {
  view: string;
  address: string;
  /** Another view, to reach this one through the switch. */
  from: string;
  segment: string;
  emptyTitle: string;
  counted: () => Promise<void>;
};

const VIEWS: ViewCase[] = [
  {
    view: "Pflanzen",
    address: "/collection?view=plants",
    from: "/collection?view=wishlist",
    segment: "Pflanzen",
    emptyTitle: "Noch keine Pflanze",
    counted: () => expectHeading("Alle · 2 Pflanzen"),
  },
  {
    view: "Arten",
    address: "/collection?view=species",
    from: "/collection?view=plants",
    segment: "Arten",
    emptyTitle: "Noch keine Art gefangen",
    counted: () => expectHeading("Alle · 2 Arten"),
  },
  {
    view: "Arten by difficulty",
    address: "/collection?view=species&sort=difficulty",
    from: "/collection?view=plants",
    segment: "Arten",
    emptyTitle: "Noch keine Art mit aktiver Pflanze",
    counted: () => expectHeading("Alle · 2 Arten"),
  },
  {
    view: "Wünsche",
    address: "/collection?view=wishlist",
    from: "/collection?view=plants",
    segment: "Wünsche",
    emptyTitle: "Noch keine Wünsche",
    counted: () => expectHeading("Offen · 2 Wünsche"),
  },
  {
    view: "Geräte",
    address: "/collection?view=equipment",
    from: "/collection?view=plants",
    segment: "Geräte",
    emptyTitle: "Noch kein Gerät erfasst",
    counted: expectDeviceCount,
  },
];

describe("US-QS-32 · SG-LIST-08 the count stands in the heading of the list, never under the title (issues 3070, 2961, 1871)", () => {
  it.each(VIEWS)(
    "US-QS-32 $view: a cold load with data, reached through the switch, keeps the switch right under the title",
    async (c) => {
      stubServer(true);
      renderAt(c.from);
      expectSwitchRightUnderTitle();
      // The segment of a view whose arrangement is in the address keeps the address: the difficulty view is opened by it.
      if (c.address.includes("sort=")) return;
      await userEvent.click(within(switcher()).getByRole("button", { name: c.segment }));
      expectSwitchRightUnderTitle();
      await c.counted();
      expectSwitchRightUnderTitle();
    },
  );

  it.each(VIEWS)(
    "US-QS-32 $view: its direct address shows the switch right under the title while loading and when loaded",
    async (c) => {
      stubServer(true);
      renderAt(c.address);
      expectSwitchRightUnderTitle();
      await c.counted();
      expectSwitchRightUnderTitle();
    },
  );

  it.each(VIEWS)(
    "US-QS-32 $view: an empty list has no heading and nothing above the switch",
    async (c) => {
      stubServer(false);
      renderAt(c.address);
      expectSwitchRightUnderTitle();
      expect(await screen.findByRole("heading", { name: c.emptyTitle })).toBeTruthy();
      expect(screen.queryByRole("heading", { name: /^(Alle|Offen) ·/ })).toBeNull();
      expectSwitchRightUnderTitle();
    },
  );

  it.each(VIEWS)(
    "US-QS-32 · P-10 $view: a failed load leaves the switch in its place and the retry brings the count",
    async (c) => {
      const server = stubServer(true);
      server.down = true;
      renderAt(c.address);
      expectSwitchRightUnderTitle();
      const retry = await screen.findByRole("button", { name: "Erneut versuchen" });
      expectSwitchRightUnderTitle();
      server.down = false;
      await userEvent.click(retry);
      await c.counted();
      expectSwitchRightUnderTitle();
    },
  );

  it("US-QS-32 the plants grouped by care phase count per group, without a total heading", async () => {
    stubServer(true);
    renderAt("/collection?view=plants&group=phase");
    expectSwitchRightUnderTitle();
    expect(await screen.findByRole("heading", { name: /^Ruhephase\s·\s1\sPflanze$/ })).toBeTruthy();
    expect(
      await screen.findByRole("heading", { name: /^Wachstumsphase\s·\s1\sPflanze$/ }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /^Alle\s·/ })).toBeNull();
    expectSwitchRightUnderTitle();
  });
});

// ---- The add action ----

const ADD_VIEWS = [
  { view: "Pflanzen", address: "/collection?view=plants", menu: "Ansicht", add: "Pflanze anlegen" },
  { view: "Arten", address: "/collection?view=species", menu: "Ansicht", add: "Pflanze anlegen" },
  {
    view: "Arten by difficulty",
    address: "/collection?view=species&sort=difficulty",
    menu: "Ansicht",
    add: "Pflanze anlegen",
  },
  { view: "Wünsche", address: "/collection?view=wishlist", menu: "Mehr", add: "Wunsch erfassen" },
  { view: "Geräte", address: "/collection?view=equipment", menu: null, add: "Gerät erfassen" },
] as const;

describe("US-QS-32 · SG-HEAD-05 one add action, last in the top bar (issue 3070)", () => {
  it.each(ADD_VIEWS)('US-QS-32 $view: the loaded bar ends with its "+"', async (c) => {
    stubServer(true);
    renderAt(c.address);
    await waitFor(() => expect(disabled(barButtons().at(-1))).toBe(false));
    await waitFor(() => expect(barNames()).toEqual(barOf(c.menu, c.add)));
  });

  it.each(ADD_VIEWS)(
    'US-QS-32 · SG-BTN-05 $view: while the list loads, only the "+" stands in the bar, last and doing nothing',
    (c) => {
      stubServer(true);
      renderAt(c.address);
      expect(barNames()).toEqual(barOf(null, c.add));
      expect(disabled(barButtons().at(-1))).toBe(true);
    },
  );

  it.each(ADD_VIEWS)(
    'US-QS-32 · SG-STATE-01 $view: an empty list has no "+", its empty state holds the action',
    async (c) => {
      stubServer(false);
      renderAt(c.address);
      await waitFor(() => expect(barNames()).toEqual(barOf(c.menu, null)));
      expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
    },
  );

  it.each(ADD_VIEWS)('US-QS-32 · P-10 $view: a failed load keeps the inactive "+"', async (c) => {
    const server = stubServer(true);
    server.down = true;
    renderAt(c.address);
    await screen.findByRole("button", { name: "Erneut versuchen" });
    expect(barNames()).toEqual(barOf(c.menu, c.add));
    expect(disabled(barButtons().at(-1))).toBe(true);
  });

  it.each([ADD_VIEWS[0], ADD_VIEWS[1], ADD_VIEWS[2]])(
    'US-QS-32 $view: the "+" opens the way to a new plant',
    async (c) => {
      stubServer(true);
      const onAdd = vi.fn();
      renderAt(c.address, onAdd);
      await waitFor(() => expect(disabled(barButtons().at(-1))).toBe(false));
      await userEvent.click(screen.getByRole("button", { name: c.add }));
      expect(onAdd).toHaveBeenCalledTimes(1);
    },
  );

  it('US-QS-32 · US-EQU-01 Geräte: the "+" opens the layer for a new device', async () => {
    stubServer(true);
    renderAt("/collection?view=equipment");
    await waitFor(() => expect(disabled(barButtons().at(-1))).toBe(false));
    await userEvent.click(screen.getByRole("button", { name: "Gerät erfassen" }));
    expect(await screen.findByRole("dialog", { name: "Neues Gerät" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Gerät erfassen", hidden: true })).toHaveLength(1);
  });
});
