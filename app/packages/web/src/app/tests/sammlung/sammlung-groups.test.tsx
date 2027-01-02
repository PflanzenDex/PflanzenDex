// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter, useLocation, useNavigationType } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { renderInTopBar } from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot.test-helpers";
import { CollectionArea } from "../../destinations/collection-area/collection-area";
import { EMPTY_DISTRIBUTION } from "../../../collection/insights/distribution-test-helpers";
import { answerCardRead } from "../../../collection/specimens/tests/cards-fake";
import { pokedexReadAnswer } from "../../../pokedex/pokedex-page/pokedex-reads-fake";
import { AnnouncerProvider } from "../../../shared/platform/announcer/announcer";
import "../../../collection/specimens/tests/plants-test-helpers";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const card = (id: string, location: string | null, lightZone: string | null): SpecimenCard => ({
  id,
  name: `Pflanze ${id}`,
  speciesId: "a1",
  marker: null,
  speciesName: "Bogenhanf",
  status: "plant" as const,
  location,
  lightZone,
  lightZoneSource: lightZone === null ? null : ("location" as const),
  lightNeedUnknown: false,
  caughtAt: "2026-10-03",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  provenance: null,
  moreTreatments: 0,
});
const cards = [
  card("1", "Wohnzimmer", "Zone 2"),
  card("2", "Flur", null),
  card("3", "Wohnzimmer", "Zone 2"),
  card("4", null, null),
];
const phase = {
  specimenId: "e1",
  name: "Bogenhanf",
  marker: null,
  speciesName: "Bogenhanf",
  speciesId: "a1",
  phase: "dormancy",
  locationId: "s1",
  targetLocationId: null,
  nextChange: { date: "2027-03-16", phase: "growth", days: 120 },
  photo: null,
};

/** The API as the page reads it: the card reads answer from `list` (FR-BES-23), `record` sees every request. */
function stubServer(list: readonly ReturnType<typeof card>[] = cards, record?: (url: URL) => void) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const u = new URL(String(url));
      const path = u.pathname;
      record?.(u);
      const own = answerCardRead(u, list);
      if (own) return own;
      if (path === "/locations")
        return response(200, {
          locations: [{ id: "s1", name: "Regal Süd", lightZoneId: null, kind: "indoor" }],
        });
      if (path === "/specimens/archived") return response(200, { archived: [] });
      if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
      if (path === "/care-phases") return response(200, { phases: [phase] });
      if (path === "/light-zones") return response(200, { zones: [] });
      if (path === "/hints") return response(200, { hints: [] });
      // The wishlist reads are answered with a failure, so the page shows its state rather than an empty object (the
      // fit check looks at the frame only): the fallback `{}` made the wishlist page read a missing list (flaky, #1915).
      if (path.startsWith("/wishes"))
        return response(503, {
          error: { code: "network.not_reachable", text: "Nicht erreichbar." },
        });
      if (path === "/specimens/light-overview") return response(200, { rows: [] });
      // The reads of the Pokédex (no caught species in these tests) and the lock states, nothing announced (issue 1625).
      const pokedex = pokedexReadAnswer(path, []);
      if (pokedex !== undefined) return response(200, pokedex);
      return response(200, {});
    }),
  );
}

function Probe() {
  const l = useLocation();
  return (
    <p data-testid="address" data-navigation={useNavigationType()}>
      {l.pathname + l.search}
    </p>
  );
}

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AnnouncerProvider>
        <CollectionArea api="http://api" token={async () => "tok"} onSpeciesChoose={() => {}} />
        <Probe />
      </AnnouncerProvider>
    </MemoryRouter>,
  );

/** The rows of the plant list ("Pflanzen"); the light-zone row above it is a list item of its own (F-0114). */
const plantItems = () => within(screen.getByRole("grid", { name: "Pflanzen" })).getAllByRole("row");

/** The entry of the menu "Ansicht" that is the current choice (SG-CTRL-02): a radio entry, checked. */
const checked = (name: string | RegExp) =>
  screen.getByRole("menuitemradio", { name }).getAttribute("aria-checked") === "true";

beforeAll(async () => {
  await Promise.all([
    import("../../../collection/collection-page/collection-page"),
    import("../../../care/phases/care-phases-page/care-phases-page"),
    import("../../../light/light-page/light-page"),
  ]);
}, 30_000);

beforeEach(() => {
  window.localStorage.clear();
  stubServer();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

const openView = async () =>
  userEvent.click(await screen.findByRole("button", { name: "Ansicht" }));

/** All plants, counted in the heading of their list (US-QS-32). */
const allHeading = () => screen.findByRole("heading", { name: /^Alle\s·\s4\sPflanzen$/ });
/** Grouped, every group counts itself and no total heading stands: its list says the plants are there. */
const listsLoaded = () => screen.findAllByRole("grid", { name: "Pflanzen" });

describe("US-QS-19 the first screen of the plants", () => {
  it("US-QS-19 holds the heading with the count, one row of modes, one insight row and a page of tiles", async () => {
    renderAt("/collection?view=plants");
    expect(await allHeading()).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
    expect(screen.getAllByRole("group", { name: "Ansicht der Sammlung" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: /^Lichtzonen/ })).toBeTruthy();
    expect(plantItems()).toHaveLength(4);
    expect(screen.getByRole("link", { name: /^Pflanze 2(\s|$)/ })).toBeTruthy();
    // No grouping control, no distribution card and no plant card on the page itself.
    expect(screen.queryByRole("group", { name: "Gruppierung der Pflanzen" })).toBeNull();
    expect(screen.queryByText("Noch kein Foto")).toBeNull();
  });

  it("US-QS-19 · US-QS-22 the area asks the frame to fit one screen for every mode", async () => {
    const { container } = renderAt("/collection?view=plants");
    await allHeading();
    expect(container.querySelector("[data-scroll-region]")).toBeNull();
    for (const mode of ["Arten", "Wünsche"]) {
      await userEvent.click(screen.getByRole("button", { name: mode }));
      await waitFor(() =>
        expect(screen.getByRole("button", { name: mode }).getAttribute("aria-pressed")).toBe(
          "true",
        ),
      );
      expect(container.querySelector("[data-scroll-region]")).toBeNull();
    }
  });
});

describe("US-QS-19 the plants can be grouped by care phase or by location", () => {
  it("US-QS-32 · US-QS-19 · SG-HEAD-05 the plants show all by default; the menu Ansicht holds the grouping, the archive and the manage action, and opening it writes nothing into the address", async () => {
    renderAt("/collection?view=plants");
    expect(await allHeading()).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Gruppierung der Pflanzen" })).toBeNull();
    await openView();
    expect(await screen.findByRole("menu", { name: "Ansicht" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Ansicht" })).toBeNull();
    expect(checked("Alle")).toBe(true);
    expect(screen.getAllByRole("menuitemradio").map((r) => r.textContent)).toEqual([
      "Alle",
      "Nach Pflegephase",
      "Nach Standort",
    ]);
    expect(screen.getByRole("menuitem", { name: "Archiv" })).toBeTruthy();
    expect(
      screen.getByRole("menuitem", { name: "Standorte und Lichtzonen verwalten" }),
    ).toBeTruthy();
    expect(screen.getByTestId("address").textContent).toBe("/collection?view=plants");
  });

  it("US-QS-15 · US-QS-19 · SG-LIST-06 · SG-LIST-08 grouped by location every place is a section with its count; the unknown place stands last with its one action; no chips stand above", async () => {
    renderAt("/collection?view=plants&group=location");
    // No row of chips stands above the sections (SG-LIST-06, issue 2784): the sticky headings are the way through the list.
    expect(screen.queryByRole("group", { name: "Zum Standort springen" })).toBeNull();
    // Every place stands in the one list, in the order of the summary; no chooser hides one.
    await screen.findByRole("heading", { level: 3, name: "Flur" });
    // The heading level follows the page: the area's title is the h1 and "Pflanzen" its h2 (SG-HEAD-03), so the places are h3.
    // The heading is the name of the place only (issue 1913, F-0123); the zone and the count stand on the line under it.
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Flur", "Wohnzimmer", "Standort unbekannt"]);
    const facts = screen
      .getAllByRole("region")
      .filter((r) => r.hasAttribute("data-group-key"))
      .map((r) => document.getElementById(r.getAttribute("aria-describedby") ?? "")?.textContent);
    expect(facts).toEqual([
      "Lichtzone unbekannt · 1\u00a0Pflanze",
      "Zone 2 · 2\u00a0Pflanzen",
      "1\u00a0Pflanze",
    ]);
    const sections = screen
      .getAllByRole("region")
      .filter((r) => r.hasAttribute("data-group-key")) as [HTMLElement, HTMLElement, HTMLElement];
    expect(sections.map((r) => r.getAttribute("data-group-key"))).toEqual([
      "Flur",
      "Wohnzimmer",
      "unplaced",
    ]);
    // Every group loads its own plants, so the rows arrive after the headings.
    expect(await within(sections[1]).findAllByRole("row")).toHaveLength(2);
    expect(await within(sections[0]).findAllByRole("row")).toHaveLength(1);
    // The group of the unknown value carries one plain action that sets it (SG-LIST-06), and no other group does.
    const unknown = within(sections[2]);
    // The plants of the group are links to their pages (FX-41.2); the one action is the only link that is no plant.
    expect(
      unknown
        .getAllByRole("link")
        .filter((l) => !l.getAttribute("href")?.startsWith("/collection/plant/")),
    ).toHaveLength(1);
    expect(unknown.getByRole("link", { name: "Standort setzen" }).getAttribute("href")).toBe(
      "/today/hints",
    );
    expect(within(sections[0]).queryByRole("link", { name: "Standort setzen" })).toBeNull();
    // The sections write nothing into the address (SG-NAV-02).
    expect(screen.getByTestId("address").textContent).toBe(
      "/collection?view=plants&group=location",
    );
    await openView();
    expect(checked("Nach Standort")).toBe(true);
  });

  it("US-BES-06 · FR-BES-23 · US-QS-15 grouped by location a group shows its full count, and every group loads its own plants, part by part", async () => {
    // Every group is a section of the one list at every width (US-QS-15, SG-LIST-01), here at a tablet width.
    setViewportWidth(1024);
    const seen: URL[] = [];
    stubServer(
      [
        ...Array.from({ length: 120 }, (_, i) => card(`w${i}`, "Wohnzimmer", "Zone 2")),
        card("f1", "Flur", null),
      ],
      (u) => seen.push(u),
    );
    renderAt("/collection?view=plants&group=location");
    expect(await screen.findByRole("heading", { name: "Wohnzimmer" })).toBeTruthy();
    expect(screen.getByText(/^Zone 2 · 120/)).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Zum Standort springen" })).toBeNull();
    expect(await screen.findAllByRole("grid", { name: "Pflanzen" })).toHaveLength(2);
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    const groupCalls = seen.filter((u) => u.pathname === "/specimens/cards");
    expect(groupCalls.some((u) => u.searchParams.get("location") === "Wohnzimmer")).toBe(true);
    expect(groupCalls.some((u) => u.searchParams.get("location") === "Flur")).toBe(true);
  });

  it("US-QS-32 · SG-STATE-02 · F-0124 · issue 1913 a location whose plants load shows rows in the shape of a plant row, and its list is aria-busy until they arrive", async () => {
    const inner = globalThis.fetch;
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        const u = new URL(String(url));
        if (u.pathname === "/specimens/cards" && u.searchParams.get("location") === "Wohnzimmer")
          await gate;
        return inner(url, init);
      }),
    );
    renderAt("/collection?view=plants&group=location");
    const section = async (key: string) =>
      (await screen.findAllByRole("region")).find(
        (r) => r.getAttribute("data-group-key") === key,
      ) as HTMLElement;
    // The section that waits keeps its heading and its line; its list is busy and holds hidden rows of the plant row's height.
    const waiting = await section("Wohnzimmer");
    const list = await within(waiting).findByRole("grid", { name: "Pflanzen" });
    await waitFor(() => expect(list.getAttribute("aria-busy")).toBe("true"));
    await waitFor(() =>
      expect(list.querySelectorAll('li[aria-hidden="true"] [aria-hidden="true"]').length).toBe(2),
    );
    expect(list.querySelectorAll("a")).toHaveLength(0);
    // The section next to it is not held back: its plant stands there while the other still loads.
    const ready = await section("Flur");
    expect(await within(ready).findAllByRole("link", { name: /^Pflanze 2/ })).toHaveLength(1);
    expect(within(ready).getByRole("grid", { name: "Pflanzen" }).hasAttribute("aria-busy")).toBe(
      false,
    );
    release();
    expect(await within(waiting).findAllByRole("link", { name: /^Pflanze [13]/ })).toHaveLength(2);
    await waitFor(() => expect(list.hasAttribute("aria-busy")).toBe(false));
    expect(list.querySelectorAll('li[aria-hidden="true"]')).toHaveLength(0);
  });

  it("US-QS-15 · US-QS-19 · US-PHA-01 · SG-LIST-06 grouped by care phase both phases stand in their fixed order; the empty one is a quiet line, not a control", async () => {
    renderAt("/collection?view=plants&group=phase");
    expect(await screen.findByRole("link", { name: /^Bogenhanf(\s|$)/ })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: /^Ruhephase\s/ })).toBeTruthy();
    // Each phase heading counts its plants, so no line under the title does (US-QS-32, issue 3070).
    expect(screen.queryByText(/mit Pflegephase$/)).toBeNull();
    // The fixed set: both phases are there, the one without a plant too (SG-LIST-06), as the headings of the page's one list.
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Ruhephase · 1\u00a0Pflanze",
      "Wachstumsphase · 0\u00a0Pflanzen",
    ]);
    const growth = screen.getByRole("region", { name: /^Wachstumsphase/ });
    expect(within(growth).getByText("Zurzeit keine Pflanze.")).toBeTruthy();
    expect(within(growth).queryByRole("button")).toBeNull();
    expect(within(growth).queryByRole("link")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    // US-QS-32: the plant row of the grouping: its one meta line names the next change, and a plant in place shows no place.
    expect(screen.getByText("Nächster Wechsel zur Wachstumsphase: 16.03.2027")).toBeTruthy();
    expect(screen.queryByText(/Soll-Phase/)).toBeNull();
    expect(screen.queryByText(/Soll-Standort: /)).toBeNull();
    await openView();
    expect(checked("Nach Pflegephase")).toBe(true);
  });

  it("US-QS-32 · US-QS-19 choosing a grouping changes the address, starts at the first entry, returns the focus to Ansicht and announces it", async () => {
    renderAt("/collection?view=plants&from=6");
    await allHeading();
    await openView();
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Nach Standort" }));
    expect(screen.queryByRole("menu", { name: "Ansicht" })).toBeNull();
    expect(screen.getByTestId("address").textContent).toBe(
      "/collection?view=plants&group=location",
    );
    expect(document.querySelector("[aria-live=polite]")?.textContent).toContain("Nach Standort");
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ansicht" })),
    );
    await openView();
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Alle" }));
    expect(screen.getByTestId("address").textContent).toBe("/collection?view=plants");
  });

  it("US-QS-32 · SG-CTRL-02 · SG-NAV-05 the chosen grouping is the checked radio entry with the check mark of the icon set, and choosing replaces the history entry", async () => {
    renderAt("/collection?view=plants");
    await allHeading();
    await openView();
    const chosen = screen.getByRole("menuitemradio", { name: "Alle" });
    expect(chosen.textContent).toBe("Alle");
    expect(chosen.querySelector("svg")?.getAttribute("class")).toContain("opacity-100");
    const other = screen.getByRole("menuitemradio", { name: "Nach Standort" });
    expect(other.getAttribute("aria-checked")).toBe("false");
    expect(other.querySelector("svg")?.getAttribute("class")).toContain("opacity-0");
    // Opening the menu pushes nothing: the address is the one the test started at.
    expect(screen.getByTestId("address").getAttribute("data-navigation")).toBe("POP");
    await userEvent.click(other);
    expect(screen.getByTestId("address").getAttribute("data-navigation")).toBe("REPLACE");
  });

  it("US-QS-32 tapping the chosen grouping again closes the menu and keeps the address of the list", async () => {
    renderAt("/collection?view=plants&group=location");
    await listsLoaded();
    await openView();
    expect(screen.getByTestId("address").textContent).toBe(
      "/collection?view=plants&group=location",
    );
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Nach Standort" }));
    await waitFor(() => expect(screen.queryByRole("menu", { name: "Ansicht" })).toBeNull());
    expect(screen.getByTestId("address").textContent).toBe(
      "/collection?view=plants&group=location",
    );
  });

  it("US-QS-32 · US-QS-19 an unknown group in the address shows all plants; the species mode opens its own menu Ansicht (issue 1096)", async () => {
    renderAt("/collection?view=plants&group=unsinn");
    expect(await allHeading()).toBeTruthy();
    await openView();
    expect(checked("Alle")).toBe(true);
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Arten" }));
    await openView();
    expect(await screen.findByRole("menu", { name: "Ansicht" })).toBeTruthy();
    expect(screen.getAllByRole("menuitemradio").map((r) => r.textContent)).toEqual([
      "Name",
      "Schwierigkeit",
    ]);
    expect(checked("Name")).toBe(true);
    expect(screen.queryByRole("menuitemradio", { name: "Nach Standort" })).toBeNull();
    expect(screen.queryByRole("menuitem")).toBeNull();
  });
});

describe("US-QS-19 Standorte und Lichtzonen verwalten opens the management in the plants", () => {
  it("US-QS-32 · US-QS-19 · US-LIC-01 the menu entry opens the management with a way back that keeps the grouping", async () => {
    renderAt("/collection?view=plants&group=location");
    await openView();
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Standorte und Lichtzonen verwalten" }),
    );
    expect(await screen.findByRole("heading", { level: 2, name: /^Standorte/ })).toBeTruthy();
    expect(screen.getByTestId("address").textContent).toBe(
      "/collection?view=plants&group=location&manage=locations",
    );
    expect(screen.queryByRole("heading", { level: 1, name: "Sammlung" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(screen.getByTestId("address").textContent).toBe(
      "/collection?view=plants&group=location",
    );
    expect(await screen.findByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
  });

  it("US-QS-14 · US-LIC-01 an address with manage=locations opens the management at once; its error state offers a retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } }),
      ),
    );
    renderAt("/collection?view=plants&manage=locations");
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
  });
});

describe("US-QS-32 the menu Ansicht follows the menu rules", () => {
  it("US-QS-32 · DS-40 Enter opens the menu on the chosen entry, Escape closes it and the focus returns to Ansicht", async () => {
    renderAt("/collection?view=plants&group=location");
    await listsLoaded();
    const opener = screen.getByRole("button", { name: "Ansicht" });
    opener.focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("menu", { name: "Ansicht" })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("menuitemradio", { name: "Nach Standort" }),
      ),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu", { name: "Ansicht" })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});

describe("US-QS-14 · US-LIC-01 the locations view is a sub-page with one page header", () => {
  it("US-QS-14 has exactly one h1 in its failing state too, and its back control sits in that page header", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } }),
      ),
    );
    renderAt("/collection?view=plants&manage=locations");
    await screen.findByRole("button", { name: "Erneut versuchen" });
    const title = screen.getByRole("heading", { level: 1 });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const header = title.closest("[data-page-header]") as HTMLElement | null;
    expect(header).not.toBeNull();
    expect(
      within(header as HTMLElement).getByRole("button", { name: "Zurück zur Sammlung" }),
    ).toBeTruthy();
  });
});

describe("US-QS-32 · SG-HEAD-05 the bar of the plants carries '+' before 'Ansicht'", () => {
  const barOf = () => document.querySelector<HTMLElement>("[data-app-bar-slot]") as HTMLElement;
  const inBar = (path: string, onSpeciesChoose = () => {}) =>
    renderInTopBar(
      <AnnouncerProvider>
        <CollectionArea
          api="http://api"
          token={async () => "tok"}
          onSpeciesChoose={onSpeciesChoose}
        />
      </AnnouncerProvider>,
      path,
    );

  it("US-QS-32 · SG-HEAD-05 the bar holds 'Ansicht' and then '+' named 'Pflanze anlegen', last (issue 3070); the content holds no add button, and the '+' starts the way to a new plant", async () => {
    const onSpeciesChoose = vi.fn();
    inBar("/collection?view=plants", onSpeciesChoose);
    const opener = await within(barOf()).findByRole("button", { name: "Ansicht" });
    const plus = within(barOf()).getByRole("button", { name: "Pflanze anlegen" });
    expect(plus.compareDocumentPosition(opener)).toBe(Node.DOCUMENT_POSITION_PRECEDING);
    expect(within(barOf()).getAllByRole("button")).toHaveLength(2);
    await allHeading();
    expect(
      within(screen.getByRole("main")).queryByRole("button", { name: "Pflanze anlegen" }),
    ).toBeNull();
    await userEvent.click(plus);
    expect(onSpeciesChoose).toHaveBeenCalledOnce();
  });

  it("US-QS-32 · SG-HEAD-05 · SG-BTN-05 the '+' waits inactive and alone while the list loads; it stays the same button when the list comes, and 'Ansicht' comes left of it", async () => {
    inBar("/collection?view=plants");
    const plus = await within(barOf()).findByRole("button", { name: "Pflanze anlegen" });
    expect(plus).toHaveProperty("disabled", true);
    expect(within(barOf()).queryByRole("button", { name: "Ansicht" })).toBeNull();
    const opener = await within(barOf()).findByRole("button", { name: "Ansicht" });
    expect(within(barOf()).getByRole("button", { name: "Pflanze anlegen" })).toBe(plus);
    expect(plus).toHaveProperty("disabled", false);
    expect(opener.compareDocumentPosition(plus)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("US-QS-32 · SG-HEAD-05 another grouping loads its list without mounting 'Ansicht' again, so a focus on it stays", async () => {
    inBar("/collection?view=plants");
    const opener = await within(barOf()).findByRole("button", { name: "Ansicht" });
    await userEvent.click(opener);
    await userEvent.click(await screen.findByRole("menuitemradio", { name: /Pflegephase/ }));
    await screen.findAllByRole("heading", { name: /Ruhe|Wachstum/ });
    expect(within(barOf()).getByRole("button", { name: "Ansicht" })).toBe(opener);
    expect(document.activeElement).toBe(opener);
  });

  it("US-QS-32 · SG-HEAD-05 the '+' belongs to the plants: the wishlist shows its own actions and the species mode shows only 'Ansicht'", async () => {
    inBar("/collection?view=plants");
    await within(barOf()).findByRole("button", { name: "Pflanze anlegen" });
    await userEvent.click(screen.getByRole("button", { name: "Wünsche" }));
    await within(barOf()).findByRole("button", { name: "Wunsch erfassen" });
    expect(within(barOf()).queryByRole("button", { name: "Pflanze anlegen" })).toBeNull();
    expect(within(barOf()).queryByRole("button", { name: "Ansicht" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Arten" }));
    await within(barOf()).findByRole("button", { name: "Ansicht" });
    expect(within(barOf()).queryByRole("button", { name: "Pflanze anlegen" })).toBeNull();
    expect(within(barOf()).queryByRole("button", { name: "Wunsch erfassen" })).toBeNull();
  });
});
