// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { ERROR_TEXTS, type SpecimenCard } from "@pflanzendex/core";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
  type InitialEntry,
} from "react-router";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { FeaturesProvider } from "@/shared/data";
import { filledIn, isTinted } from "@/shared/ui/button.roles";
import { pushedFrom, pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { EMPTY_DISTRIBUTION } from "../../insights/distribution-test-helpers";
import { PlantsScreen } from "../plants-screen";
import { pagesOf, summaryOf } from "../../specimens/tests/plants-test-helpers";
import type { PlantSlots } from "../plant-layers/layer-ids";
import {
  layOut,
  setWindowHeight,
} from "@/shared/patterns/display/panels/popover/use-popup.test-helpers";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = (extra: Partial<SpecimenCard> = {}): SpecimenCard => ({
  id: "e1",
  name: "Aloe",
  speciesId: "a1",
  marker: null,
  speciesName: "Aloe vera",
  status: "plant",
  location: "Regal Süd",
  lightZone: "Zone 3",
  lightZoneSource: "location",
  lightNeedUnknown: false,
  caughtAt: "2026-09-01",
  photo: null,
  lastMeasurement: { date: "2026-10-01", value: 12.5, quality: "healthy", note: null },
  treatment: null,
  provenance: null,
  moreTreatments: 0,
  ...extra,
});

function Where() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const type = useNavigationType();
  return (
    <>
      <span data-testid="address">{`${pathname}${search}`}</span>
      <span data-testid="step">{type}</span>
      <button type="button" onClick={() => void navigate(-1)}>
        Browser zurück
      </button>
    </>
  );
}

const SLOTS: PlantSlots = {
  growth: () => <p>Trend: stabil</p>,
  history: () => <p>Verlauf der Messungen</p>,
  care: () => <p>Behandlungen der Pflanze</p>,
  water: () => (
    <button type="button" className="border">
      Gießen
    </button>
  ),
};

type Extra = Partial<Parameters<typeof PlantsScreen>[0]>;
const LIST = "/collection?view=plants";
const PLANT = "/collection/plant/e1";

/** The screen as the area renders it: the list at `/collection`, the page of a plant at `/collection/plant/:pageId`. */
function show(
  cards: SpecimenCard[],
  extra: Extra = {},
  at: string | InitialEntry[] = PLANT,
  features: Record<string, boolean> = {},
) {
  const screenOf = (plantId?: string) => (
    <LayerHost>
      <PlantsScreen
        cards={cards}
        plants={pagesOf(cards)}
        summary={summaryOf(cards)}
        distribution={EMPTY_DISTRIBUTION.distribution}
        archived={[]}
        photoAccess={{ api: "http://api", token: async () => "tok" }}
        onSpeciesChoose={vi.fn()}
        onManage={vi.fn()}
        onRestore={vi.fn()}
        onArchivedCatchDate={vi.fn()}
        embedded
        slots={SLOTS}
        {...(plantId ? { plantId } : {})}
        {...extra}
      />
    </LayerHost>
  );
  function PlantRoute() {
    return screenOf(useParams()["pageId"]);
  }
  return render(
    <MemoryRouter
      initialEntries={typeof at === "string" ? [LIST, at] : at}
      initialIndex={typeof at === "string" ? 1 : at.length - 1}
    >
      <FeaturesProvider features={features}>
        <Routes>
          <Route path="/collection" element={screenOf()} />
          <Route path="/collection/plant/:pageId" element={<PlantRoute />} />
          <Route path="/collection/labels" element={null} />
        </Routes>
      </FeaturesProvider>
      <Where />
    </MemoryRouter>,
  );
}
const address = () => screen.getByTestId("address").textContent;
/** How the router came to the address: `POP` after a step back, `REPLACE` after a replaced entry. */
const step = () => screen.getByTestId("step").textContent;
const page = () => screen.getByRole("heading", { level: 1, name: "Aloe" }).closest("section");

describe("US-QS-32 · FX-41.2 a plant is a pushed page of the Sammlung on every width, never a sheet", () => {
  it("US-QS-32 a tile of the list is a link to /collection/plant/<id>", async () => {
    setViewportWidth(360);
    show([card()], {}, "/collection?view=plants");
    const tile = await screen.findByRole("link", { name: /^Aloe(\s|$)/ });
    expect(tile.getAttribute("href")).toBe(PLANT);
  });

  for (const width of [360, 768, 1280]) {
    it(`US-QS-32 · SG-HEAD-04 at ${width} px the page has one h1 with the name, the chevron back to the Sammlung and no dialog`, async () => {
      setViewportWidth(width);
      show([card()]);
      expect(await screen.findAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(screen.getByRole("heading", { level: 1, name: "Aloe" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.queryByRole("complementary")).toBeNull();
      expect(page()?.closest("[class*='rounded-2xl']")).toBeNull();
    });
  }

  it("US-QS-32 the chevron replaces the page by the list when no entry of the app lies below", async () => {
    setViewportWidth(360);
    show([card()]);
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(address()).toBe(LIST);
  });

  it("US-QS-23 · US-QS-32 the page shows the name, the chips and the four tabs", async () => {
    setViewportWidth(360);
    show([
      card({ treatment: { reason: "Neem", dueDate: { kind: "soon", days: 2, text: "in 2 Tg." } } }),
    ]);
    const chips = await screen.findByRole("list", { name: "Auf einen Blick" });
    expect(within(chips).getByText("Zone 3")).toBeTruthy();
    expect(within(chips).getByText("Regal Süd")).toBeTruthy();
    expect(within(chips).getByText("Behandeln")).toBeTruthy();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Überblick",
      "Verlauf",
      "Pflege",
      "Standort",
    ]);
  });

  it("US-QS-32 · US-QS-23 the chips stand inside the tab Überblick only: the other tabs have no chip row, and Standort says location and zone as its own rows (owner decision 2026-12-22)", async () => {
    setViewportWidth(360);
    show(
      [
        card({
          treatment: { reason: "Neem", dueDate: { kind: "soon", days: 2, text: "in 2 Tg." } },
        }),
      ],
      { locations: [{ id: "s1", name: "Regal Süd" } as never], onLocate: vi.fn() },
    );
    const chips = await screen.findByRole("list", { name: "Auf einen Blick" });
    expect(screen.getByRole("tabpanel").contains(chips)).toBe(true);
    for (const tab of ["Verlauf", "Pflege", "Standort"]) {
      await userEvent.click(screen.getByRole("tab", { name: tab }));
      expect(screen.queryByRole("list", { name: "Auf einen Blick" }), tab).toBeNull();
    }
    expect(screen.getByText("Lichtzone: Zone 3 (vom Standort)")).toBeTruthy();
    expect((screen.getByLabelText("Standort für „Aloe“") as HTMLSelectElement).value).toBe("s1");
  });

  it("US-QS-23 · P-08 an unknown zone and location read unbekannt in the chips", async () => {
    setViewportWidth(360);
    show([card({ lightZone: null, lightZoneSource: null, location: null })]);
    const chips = await screen.findByRole("list", { name: "Auf einen Blick" });
    expect(within(chips).getByText("Zone unbekannt")).toBeTruthy();
    expect(within(chips).getByText("Standort unbekannt")).toBeTruthy();
  });

  it("NFR-13 the four tabs wrap at 200 % text instead of scrolling sideways", async () => {
    setViewportWidth(360);
    show([card()]);
    const strip = await screen.findByRole("tablist", { name: "Bereiche der Pflanze" });
    expect(strip.className.split(" ")).toContain("flex-wrap");
    expect(strip.className.split(" ")).not.toContain("overflow-x-auto");
  });

  it("US-QS-32 · SG-CTRL-01 · F-0041 the selected tab has a raised fill and a semibold label, the others a normal weight", async () => {
    setViewportWidth(360);
    show([card()]);
    const selected = await screen.findByRole("tab", { name: "Überblick", selected: true });
    expect(selected.className).toContain("bg-card");
    expect(selected.className).toContain("font-semibold");
    expect(screen.getByRole("tab", { name: "Pflege" }).className).toContain("font-normal");
  });
});

describe("US-QS-32 · SG-NAV-05 the tab is in the address, replaced, so one Back leaves the plant", () => {
  it("US-QS-32 a tab change replaces the entry: one Back from any tab returns to the list", async () => {
    setViewportWidth(360);
    show([card()]);
    for (const tab of ["Verlauf", "Pflege", "Standort"])
      await userEvent.click(await screen.findByRole("tab", { name: tab }));
    expect(address()).toBe(`${PLANT}?tab=standort`);
    act(() => screen.getByText("Browser zurück").click());
    expect(address()).toBe(LIST);
  });

  it("US-QS-23 a copied link or a reload restores the tab", async () => {
    setViewportWidth(360);
    show([card()], {}, `${PLANT}?tab=standort`);
    expect(await screen.findByRole("tab", { name: "Standort", selected: true })).toBeTruthy();
    expect(screen.getByText("Standort: Regal Süd")).toBeTruthy();
  });

  it("US-QS-23 an unknown tab in the address shows the overview", async () => {
    setViewportWidth(360);
    show([card()], {}, `${PLANT}?tab=nichts`);
    expect(await screen.findByRole("tab", { name: "Überblick", selected: true })).toBeTruthy();
  });

  it("US-QS-32 · #1967 F-0195 a tab change leaves the part of the address behind: Pflege opens without &teil= again", async () => {
    setViewportWidth(360);
    show([card()], {}, `${PLANT}?tab=pflege&teil=profil`);
    expect(await screen.findByRole("heading", { name: "Pflegeprofil" })).toBeTruthy();
    await userEvent.click(screen.getByRole("tab", { name: "Überblick" }));
    expect(address()).toBe(`${PLANT}?tab=ueberblick`);
    await userEvent.click(screen.getByRole("tab", { name: "Pflege" }));
    expect(address()).toBe(`${PLANT}?tab=pflege`);
    expect(screen.getByText("Behandlungen der Pflanze")).toBeTruthy();
  });

  it("US-QS-23 'Behandlung planen' leads to the tab Pflege", async () => {
    setViewportWidth(360);
    show([card()]);
    await userEvent.click(await screen.findByRole("button", { name: "Behandlung planen" }));
    expect(address()).toBe(`${PLANT}?tab=pflege`);
  });
});

describe("US-QS-23 Überblick", () => {
  it("US-QS-23 shows the last measurement with its date, the trend, the state and no scroll area of its own", async () => {
    setViewportWidth(360);
    show([card()]);
    const panel = await screen.findByRole("tabpanel");
    expect(within(panel).getByText(/Letzte Messung: 12,5 cm/)).toBeTruthy();
    expect(within(panel).getByText(/am 01\.10\.2026/)).toBeTruthy();
    expect(within(panel).getByText("Trend: stabil")).toBeTruthy();
    // The quality is told once, with the measurement; no "Qualität:" line repeats it (issue 1889, F-0083, Q14).
    expect(within(panel).getAllByText("Gesund")).toHaveLength(1);
    expect(within(panel).queryByText("Qualität:", { exact: false })).toBeNull();
    expect(panel.innerHTML).not.toMatch(/overflow-(y-)?(auto|scroll)/);
  });

  it("US-QS-23 · US-QS-18 an overdue treatment reads '11 Tage überfällig', never 'Tg.'", async () => {
    setViewportWidth(360);
    show([
      card({
        treatment: {
          reason: "Wollläuse",
          dueDate: { kind: "overdue", days: 11, text: "überfällig seit 11 Tg." },
        },
      }),
    ]);
    const panel = await screen.findByRole("tabpanel");
    expect(within(panel).getByText("11 Tage überfällig")).toBeTruthy();
    expect(panel.textContent).not.toMatch(/Tg\./);
  });

  it("US-QS-23 · P-08 · #1967 F-0196 without a measurement the overview says 'noch keine Messung' once and invents no trend", async () => {
    setViewportWidth(360);
    show([card({ lastMeasurement: null })], { slots: {} });
    const panel = await screen.findByRole("tabpanel");
    expect(within(panel).getAllByText(/noch keine Messung/)).toHaveLength(1);
    expect(within(panel).queryByText(/Trend:|Wachstum:/)).toBeNull();
  });

  it("US-QS-23 · US-QS-32 · P-08 with a measurement but no growth slot the overview says 'Wachstum: unbekannt', nothing is invented", async () => {
    setViewportWidth(360);
    show([card()], { slots: {} });
    const panel = await screen.findByRole("tabpanel");
    expect(within(panel).getByText("Wachstum: unbekannt")).toBeTruthy();
  });

  it("US-QS-23 etiolated growth is never a success on the overview", async () => {
    setViewportWidth(360);
    show([
      card({
        lastMeasurement: { date: "2026-10-01", value: 20, quality: "etiolated", note: null },
      }),
    ]);
    expect((await screen.findAllByText("Vergeilt/dünn")).length).toBeGreaterThan(0);
    expect(screen.getByText(/kein Erfolgssignal/)).toBeTruthy();
  });
});

describe("US-QS-32 · SG-SHEET-08 the quick actions Messen, Gießen and Foto stand at the top of the page", () => {
  it("US-QS-32 · SG-SHEET-08 the row stands under the title and the tabs follow it directly, the chips come inside the overview; only Messen is filled (owner decision 2026-12-22)", async () => {
    setViewportWidth(360);
    const onMeasure = vi.fn();
    show([card()], { onMeasure });
    const row = await screen.findByRole("group", { name: "Schnellaktionen" });
    const follows = (a: Element, b: Element) =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(follows(screen.getByRole("heading", { level: 1, name: "Aloe" }), row)).toBe(true);
    const tablist = screen.getByRole("tablist");
    expect(follows(row, tablist)).toBe(true);
    // Nothing stands between the quick actions and the tabs: the next element of the block of the row is the block of the tabs.
    const rowBlock = row.parentElement as HTMLElement;
    expect(rowBlock.nextElementSibling?.contains(tablist)).toBe(true);
    // 24 px between the quick actions and the tabs: both are sections of the page (SG-SHAPE-09, US-QS-15).
    expect(rowBlock.parentElement?.className.split(" ")).toContain("gap-6");
    expect(follows(tablist, screen.getByRole("list", { name: "Auf einen Blick" }))).toBe(true);
    const buttons = within(row).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Messen", "Gießen", "Foto"]);
    expect(buttons.filter((b) => b.className.includes("bg-primary"))).toHaveLength(1);
    await userEvent.click(within(row).getByRole("button", { name: "Messen: Aloe" }));
    expect(onMeasure).toHaveBeenCalledOnce();
    expect(onMeasure.mock.calls[0]?.[1]).toBeUndefined();
  });

  it("US-QS-32 the row stays on every tab and keeps the same Gießen button, so nothing moves and no focus is lost", async () => {
    setViewportWidth(360);
    show([card()], { onMeasure: vi.fn() });
    const water = await screen.findByRole("button", { name: "Gießen" });
    water.focus();
    for (const tab of ["Verlauf", "Pflege", "Standort", "Überblick"]) {
      await userEvent.click(screen.getByRole("tab", { name: tab }));
      expect(screen.getByRole("group", { name: "Schnellaktionen" }), tab).toBeTruthy();
      expect(screen.getByRole("button", { name: "Gießen" }), tab).toBe(water);
    }
  });

  it("US-QS-15 · issue 2424 Foto asks for the measure sheet with the photo picker started", async () => {
    setViewportWidth(360);
    const onMeasure = vi.fn();
    show([card()], { onMeasure });
    await userEvent.click(await screen.findByRole("button", { name: "Foto: Aloe" }));
    expect(onMeasure).toHaveBeenCalledWith(expect.objectContaining({ id: "e1" }), { photo: true });
  });

  it("US-QS-23 · issue 2424 a page that cannot measure has Gießen alone in the quick actions: no Messen, no Foto", async () => {
    setViewportWidth(360);
    show([card()]);
    const row = await screen.findByRole("group", { name: "Schnellaktionen" });
    expect(
      within(row)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Gießen"]);
  });

  it("US-QS-32 · SG-STATE-02 · issue 2424 while 'Gießen' loads, its disabled button stands in its place between 'Messen' and 'Foto'", async () => {
    setViewportWidth(360);
    const never = new Promise<never>(() => undefined);
    function Pending(): ReactNode {
      throw never;
    }
    show([card()], { onMeasure: vi.fn(), slots: { ...SLOTS, water: () => <Pending /> } });
    const water = await screen.findByRole("button", { name: "Gießen" });
    expect((water as HTMLButtonElement).disabled).toBe(true);
    expect(water.previousElementSibling).toBe(screen.getByRole("button", { name: "Messen: Aloe" }));
    expect(water.nextElementSibling).toBe(screen.getByRole("button", { name: "Foto: Aloe" }));
  });
});

describe("US-QS-23 the other tabs", () => {
  it("US-QS-23 Verlauf shows the history part of the care module", async () => {
    setViewportWidth(360);
    show([card()], {}, `${PLANT}?tab=verlauf`);
    expect(await screen.findByText("Verlauf der Messungen")).toBeTruthy();
  });

  it("US-QS-32 · #1968 · Q11 Pflege is one scrolling tab: the treatments first, then the section Pflegeprofil with the link to its page, and no second segmented control", async () => {
    setViewportWidth(360);
    show([card()], {}, `${PLANT}?tab=pflege`);
    const panel = await screen.findByRole("tabpanel");
    expect(await within(panel).findByText("Behandlungen der Pflanze")).toBeTruthy();
    expect(within(panel).getByRole("heading", { level: 2, name: "Pflegeprofil" })).toBeTruthy();
    expect(within(panel).queryByRole("group", { name: "Teile der Pflege" })).toBeNull();
    for (const name of ["Behandlungen", "Pflegeprofil", "Umtopfen"])
      expect(within(panel).queryByRole("button", { name, pressed: true })).toBeNull();
    // The profile's link pushes its page; the tab stays in the address below it.
    await userEvent.click(within(panel).getByRole("link", { name: "Pflegeprofil bearbeiten" }));
    expect(address()).toBe(`${PLANT}?tab=pflege&page=care-profile`);
    expect(step()).toBe("PUSH");
  });

  it("US-BES-09 · US-QS-32 the care profile is a page under the plant: title, the plant's name, no dialog, and the chevron returns to the tab Pflege (SG-SHEET-01, SG-NAV-04)", async () => {
    setViewportWidth(360);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ entries: [], locations: [], zones: [] })),
    );
    show([card()], {}, `${PLANT}?tab=pflege&teil=profil`);
    await userEvent.click(await screen.findByRole("link", { name: "Pflegeprofil bearbeiten" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Pflegeprofil" })).toBeTruthy();
    expect(screen.getByText("Aloe", { selector: "p.line-clamp-2" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(await screen.findByText("Du hast noch keine Pflanze dieser Art")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Aloe" }));
    expect(screen.getByRole("tab", { name: "Pflege", selected: true })).toBeTruthy();
    expect(address()).toBe(`${PLANT}?tab=pflege&teil=profil`);
    expect(step()).toBe("POP");
  });

  it("US-QS-32 Q-98 the old address ?sheet=profil-<id> of a plant leads to the page by replace and keeps the other parameters", async () => {
    setViewportWidth(360);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ entries: [], locations: [], zones: [] })),
    );
    show([card()], {}, `${PLANT}?sheet=profil-e1&field=lichtbedarf`);
    expect(await screen.findByRole("heading", { level: 1, name: "Pflegeprofil" })).toBeTruthy();
    expect(address()).toBe(`${PLANT}?field=lichtbedarf&page=care-profile&tab=pflege`);
    expect(step()).toBe("REPLACE");
  });

  it("US-QS-23 Standort shows location and zone with its source and the actions to change them", async () => {
    setViewportWidth(360);
    const onLightZone = vi.fn();
    show(
      [card()],
      { onLightZone, locations: [{ id: "s1", name: "Regal Süd" } as never], onLocate: vi.fn() },
      `${PLANT}?tab=standort`,
    );
    expect(await screen.findByText("Lichtzone: Zone 3 (vom Standort)")).toBeTruthy();
    expect(screen.getByLabelText("Standort für „Aloe“")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Lichtzone ändern: Aloe" }));
    expect(onLightZone).toHaveBeenCalledOnce();
  });

  it("US-QS-23 · P-08 Standort says unbekannt for an unknown location and zone", async () => {
    setViewportWidth(360);
    show(
      [card({ location: null, lightZone: null, lightZoneSource: null })],
      { locations: [], onLocate: vi.fn() },
      `${PLANT}?tab=standort`,
    );
    expect(await screen.findByText("Standort: unbekannt")).toBeTruthy();
    expect(screen.getByText("Lichtzone: unbekannt")).toBeTruthy();
  });
});

describe("US-QS-32 · SG-BTN-02 one filled button on a page: the quick actions keep it on every tab", () => {
  const onTab = async (tab: string) => {
    setViewportWidth(360);
    show(
      [card()],
      {
        locations: [{ id: "s1", name: "Regal Süd" } as never],
        onLocate: vi.fn(),
        onLightZone: vi.fn(),
        onMeasure: vi.fn(),
        onRepot: vi.fn(),
      },
      `${PLANT}?tab=${tab}`,
    );
    await screen.findByRole("heading", { level: 1, name: "Aloe" });
    return page() as HTMLElement;
  };

  for (const tab of ["ueberblick", "verlauf", "pflege", "standort"]) {
    it(`US-QS-32 · SG-BTN-02 on the tab ${tab} 'Messen' is the only filled button`, async () => {
      const section = await onTab(tab);
      expect(filledIn(section).map((b) => b.getAttribute("aria-label"))).toEqual(["Messen: Aloe"]);
    });
  }

  it("US-QS-32 · SG-BTN-02 on 'Standort' 'Lichtzone ändern' and 'Standort setzen' are tinted", async () => {
    const section = await onTab("standort");
    for (const name of ["Lichtzone ändern: Aloe", "Standort setzen: Aloe"])
      expect(isTinted(within(section).getByRole("button", { name }))).toBe(true);
  });
});

describe("US-QS-32 · P-10 a location is sent from the page; a refusal shows at its control, never as a toast", () => {
  const refusal = { code: "location.not_found", text: "raw server text" };
  const choose = async () => {
    await userEvent.selectOptions(await screen.findByLabelText("Standort für „Aloe“"), "s1");
    await userEvent.click(screen.getByRole("button", { name: "Standort setzen: Aloe" }));
  };
  const withLocations = { locations: [{ id: "s1", name: "Regal Süd" } as never] };

  it("US-QS-32 choosing a location sends it", async () => {
    setViewportWidth(360);
    const onLocate = vi.fn(async () => null);
    show([card({ location: null })], { ...withLocations, onLocate }, `${PLANT}?tab=standort`);
    await choose();
    expect(onLocate).toHaveBeenCalledWith("e1", "s1", expect.stringContaining("Regal Süd"));
  });

  it("US-QS-32 · P-10 a refusal shows its German text under the button, the page stays", async () => {
    setViewportWidth(360);
    const onLocate = vi.fn(async () => refusal);
    show([card({ location: null })], { ...withLocations, onLocate }, `${PLANT}?tab=standort`);
    await choose();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(ERROR_TEXTS["location.not_found"]);
    expect(alert.textContent).not.toContain("raw server text");
    expect(address()).toBe(`${PLANT}?tab=standort`);
  });

  it("US-QS-03 · US-QS-32 a key conflict carries 'Hinweis schließen', which hands its key back", async () => {
    setViewportWidth(360);
    const dismiss = vi.fn();
    const onLocate = vi.fn(async () => ({
      code: "idempotency.key_conflict",
      text: "raw",
      dismiss,
    }));
    show([card({ location: null })], { ...withLocations, onLocate }, `${PLANT}?tab=standort`);
    await choose();
    await userEvent.click(await screen.findByRole("button", { name: "Hinweis schließen" }));
    expect(dismiss).toHaveBeenCalledOnce();
  });
});

describe("US-QS-32 · SG-HEAD-04 · SG-NAV-09 a plant that is read or cannot be read keeps its page", () => {
  it("US-QS-32 · SG-NAV-09 · P-10 a direct link to a well-formed id that names no plant shows the not-found page with its address, one h1 and the way back, no retry", async () => {
    setViewportWidth(360);
    const unknown = "/collection/plant/00000000-0000-4000-8000-000000000000";
    const fetcher = vi.fn(async () =>
      Response.json({ error: { code: "specimen.not_found", text: "raw" } }, { status: 404 }),
    );
    vi.stubGlobal("fetch", fetcher);
    show([card()], {}, unknown);
    expect(await screen.findByText("Diese Pflanze gibt es nicht in deiner Sammlung")).toBeTruthy();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(address()).toBe(unknown);
    expect(screen.queryByText(ERROR_TEXTS["specimen.not_found"])).toBeNull();
    expect(screen.queryByRole("button", { name: "Erneut versuchen" })).toBeNull();
    expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Zur Sammlung" }));
    expect(address()).toBe(LIST);
    vi.unstubAllGlobals();
  });

  it("US-QS-32 · SG-NAV-09 · P-10 a read that fails for another reason keeps the error and its retry: only an answer 'not found' names no plant", async () => {
    setViewportWidth(360);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ error: { code: "server.error", text: "raw" } }, { status: 500 }),
      ),
    );
    show([card()], {}, "/collection/plant/00000000-0000-4000-8000-000000000000");
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(screen.queryByText("Diese Pflanze gibt es nicht in deiner Sammlung")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("US-QS-32 · SG-NAV-09 · P-10 an address whose id does not decode names no plant: the page keeps its address, asks nothing of the server and says why", async () => {
    setViewportWidth(360);
    // react-router logs the undecodable address on purpose (P-10): the test asserts that line instead of printing it.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    show([card()], { plantId: "" }, "/collection/plant/%E0%A4%A");
    expect(await screen.findByText("Diese Pflanze gibt es nicht in deiner Sammlung")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(address()).toBe("/collection/plant/%E0%A4%A");
    expect(fetcher).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("could not be decoded because it is a malformed URL segment"),
    );
    warn.mockRestore();
    await userEvent.click(screen.getByRole("button", { name: "Zur Sammlung" }));
    expect(address()).toBe(LIST);
    vi.unstubAllGlobals();
  });
});

describe("US-QS-23 Mehr", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setWindowHeight(768);
  });

  it("US-QS-32 the rarer actions sit in the menu Mehr in the bar and each opens its flow", async () => {
    setViewportWidth(360);
    const handlers = { onMark: vi.fn(), onCatchDate: vi.fn(), onArchive: vi.fn(async () => null) };
    show([card()], handlers);
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "Kennzeichen ändern",
      "Fangdatum ändern",
      "Etikett drucken",
      "Pflanze archivieren",
    ]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Kennzeichen ändern" }));
    expect(handlers.onMark).toHaveBeenCalledWith(expect.objectContaining({ id: "e1" }));
  });

  it("US-BES-07 · US-QS-32 · #1977 Archivieren acts at once, asks nothing and returns to the list", async () => {
    setViewportWidth(360);
    const onArchive = vi.fn(async () => null);
    show([card()], { onArchive });
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Pflanze archivieren" }));
    expect(onArchive).toHaveBeenCalledWith(expect.objectContaining({ id: "e1" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(address()).toBe(LIST));
  });

  it("US-BES-07 · US-QS-03 a second archive of the plant that is being archived leaves the page where it is: no step, no alert", async () => {
    setViewportWidth(360);
    const onArchive = vi.fn(async () => "already_running" as const);
    show([card()], { onArchive });
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Pflanze archivieren" }));
    expect(onArchive).toHaveBeenCalledTimes(1);
    expect(address()).toBe(PLANT);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(page()).toBeTruthy();
  });

  it("US-BES-07 · US-QS-32 · P-10 a refused archive keeps the page and shows its German text as an alert", async () => {
    setViewportWidth(360);
    const onArchive = vi.fn(async () => ({ code: "specimen.not_found", text: "raw" }));
    show([card()], { onArchive });
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Pflanze archivieren" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Die Pflanze konnte nicht archiviert werden.");
    expect(alert.textContent).toContain(ERROR_TEXTS["specimen.not_found"]);
    expect(address()).toBe(PLANT);
  });

  it("US-QS-32 the menu items name object and verb: Umtopfen eintragen for a plant, Eintopfen eintragen for a cutting", async () => {
    setViewportWidth(360);
    show([card()], { onRepot: vi.fn() });
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    expect(screen.getByRole("menuitem", { name: "Umtopfen eintragen" })).toBeTruthy();
    cleanup();
    show([card({ status: "cutting" })], { onRepot: vi.fn() });
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    expect(screen.getByRole("menuitem", { name: "Eintopfen eintragen" })).toBeTruthy();
  });

  it("US-BES-17 · Q-133 'Etikett drucken' opens 'Etiketten drucken' with this plant picked", async () => {
    setViewportWidth(360);
    show([card()]);
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Etikett drucken" }));
    expect(address()).toBe("/collection/labels?plant=e1");
    expect(step()).toBe("PUSH");
  });

  it("US-QS-23 without any rarer action there is no menu", async () => {
    setViewportWidth(360);
    // The pot labels switched off (P-12): no "Etikett drucken" either.
    show([card()], {}, PLANT, { pot_labels: false });
    await screen.findByRole("heading", { level: 1, name: "Aloe" });
    expect(screen.queryByRole("button", { name: "Mehr" })).toBeNull();
  });

  it("US-QS-32 the Mehr menu keeps all five entries inside a 360 x 640 window", async () => {
    setViewportWidth(360);
    setWindowHeight(640);
    const panel = { left: 152, top: 400, width: 192, height: 206 };
    layOut({ root: { left: 300, top: 8, width: 44, height: 44 }, panel }, () =>
      screen.queryByRole("menu"),
    );
    show([card()], {
      onRepot: vi.fn(),
      onMark: vi.fn(),
      onCatchDate: vi.fn(),
      onArchive: vi.fn(async () => null),
    });
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    expect(screen.getAllByRole("menuitem")).toHaveLength(5);
  });
});

describe("US-QS-32 · F-0045 the photo opens in the viewer of the app, not in a new tab", () => {
  it("US-QS-32 · SG-PHOTO-05 · F-0045 the photo is a button that opens the in-app viewer; there is no link with a new tab", async () => {
    setViewportWidth(360);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL) =>
        String(url).includes("/repot-plan")
          ? Response.json({ error: { code: "x.y" } }, { status: 500 })
          : new Response(new Blob(["x"], { type: "image/webp" })),
      ),
    );
    URL.createObjectURL = vi.fn(() => "blob:photo");
    show([card({ photo: { url: "/photos/p1", date: "2026-10-01" } as never })]);
    const photo = await screen.findByRole("button", { name: /Foto von Aloe/ });
    await userEvent.click(photo);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(document.querySelector("a[target='_blank']")).toBeNull();
    vi.unstubAllGlobals();
  });
});

/** The Pflege tab with a list of three treatments; an old address may still hold the page part `ofrom` of the care part. */
function PagedCare() {
  return (
    <ScrollEntries
      items={["Erste Behandlung", "Zweite Behandlung", "Dritte Behandlung"]}
      pageSize={1}
      label="Behandlungen"
      renderItem={(item) => <p>{item}</p>}
    />
  );
}

describe("US-QS-15 issue 2147 · the page of a plant leaves no part of its tab behind in the list", () => {
  it("US-QS-15 · US-QS-32 a reload on Pflege with an old position shows one scroll list, and Back leaves a list without tab or position", async () => {
    setViewportWidth(768);
    show(
      [card(), card({ id: "e2", name: "Basilikum", speciesName: "Ocimum basilicum" })],
      { slots: { ...SLOTS, care: () => <PagedCare /> } },
      `${PLANT}?tab=pflege&ofrom=2`,
    );
    expect(await screen.findByRole("tab", { name: "Pflege", selected: true })).toBeTruthy();
    expect(screen.queryByText(/Seite \d+ von \d+/)).toBeNull();
    act(() => screen.getByText("Browser zurück").click());
    expect(address()).toBe(LIST);
    await userEvent.click(await screen.findByRole("link", { name: /^Basilikum(\s|$)/ }));
    expect(address()).toBe("/collection/plant/e2");
    expect(await screen.findByRole("tab", { name: "Überblick", selected: true })).toBeTruthy();
  });
});

describe("US-BES-18 · US-BES-19 · SG-NAV-05 the chevron of a sub-page goes to the plant its label names", () => {
  const NOTES = { pathname: "/collection/plant/e1", search: "?page=notes" };
  const quiet = () =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL) =>
        // The repot facts of "Überblick" read the plan; here it is not available (US-ONB-09), the page needs no more.
        String(url).includes("/repot-plan")
          ? Response.json({ error: { code: "x.y" } }, { status: 500 })
          : String(url).endsWith("/locations")
            ? Response.json({ locations: [] })
            : Response.json({ id: "e1", notes: null }),
      ),
    );
  const chevron = () => screen.findByRole("button", { name: "Zurück zu Aloe" });

  for (const sub of ["notes", "signs"]) {
    it(`US-QS-32 the sub-page ?page=${sub} is one page with the plant's name in its chevron`, async () => {
      setViewportWidth(360);
      quiet();
      show([card()], {}, [LIST, { pathname: "/collection/plant/e1", search: `?page=${sub}` }]);
      expect(await chevron()).toBeTruthy();
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      vi.unstubAllGlobals();
    });
  }

  it("US-BES-18 a sub-page its opener pushed from the plant's page goes one entry back: the plant on the tab it was left on", async () => {
    setViewportWidth(360);
    quiet();
    show([card()], {}, [
      LIST,
      { pathname: "/collection/plant/e1", search: "?tab=pflege" },
      { ...NOTES, state: pushedFrom("/collection/plant/e1") },
    ]);
    await userEvent.click(await chevron());
    expect(address()).toBe("/collection/plant/e1?tab=pflege");
    expect(step()).toBe("POP");
    vi.unstubAllGlobals();
  });

  it("US-BES-18 a sub-page with another page of the app below replaces itself by the plant, not by that page", async () => {
    setViewportWidth(360);
    quiet();
    show([card()], {}, [
      LIST,
      { pathname: "/collection/plant/e2" },
      { ...NOTES, state: pushedFrom("/collection/plant/e2") },
    ]);
    await userEvent.click(await chevron());
    expect(address()).toBe(PLANT);
    expect(step()).toBe("REPLACE");
    vi.unstubAllGlobals();
  });

  it("US-BES-18 a sub-page that only knows some entry of the app below (no name of it) replaces itself by the plant too", async () => {
    setViewportWidth(360);
    quiet();
    show([card()], {}, [LIST, { ...NOTES, state: pushedState() }]);
    await userEvent.click(await chevron());
    expect(address()).toBe(PLANT);
    expect(step()).toBe("REPLACE");
    vi.unstubAllGlobals();
  });

  it("US-BES-18 a direct link to a sub-page replaces itself by the plant", async () => {
    setViewportWidth(360);
    quiet();
    show([card()], {}, [NOTES]);
    await userEvent.click(await chevron());
    expect(address()).toBe(PLANT);
    expect(step()).toBe("REPLACE");
    vi.unstubAllGlobals();
  });
});

describe("US-QS-32 · SG-TYPE-06 the page of a plant sets its scientific name in italics (issue 2175)", () => {
  it("US-QS-32 · SG-TYPE-08 a species without a German name gives an italic heading, its marker upright", async () => {
    setViewportWidth(360);
    show([
      card({
        name: "Aloe vera – Zweite",
        marker: "Zweite",
        speciesName: "Aloe vera",
        speciesLatinName: "Aloe vera",
        speciesGermanName: null,
      }),
    ]);
    const heading = await screen.findByRole("heading", { level: 1, name: "Aloe vera – Zweite" });
    expect(heading.querySelector("i")?.textContent).toBe("Aloe vera");
  });

  it("US-QS-32 · SG-TYPE-08 a German name stays upright", async () => {
    setViewportWidth(360);
    show([card({ speciesLatinName: "Aloe vera", speciesGermanName: "Aloe" })]);
    const heading = await screen.findByRole("heading", { level: 1, name: "Aloe" });
    expect(heading.querySelector("i")).toBeNull();
  });
});

describe("US-VAR-08 the warning stands on the page of a variegated plant", () => {
  const warning = vi.fn<NonNullable<PlantSlots["warning"]>>((c, content) => (
    <>
      <p>Warnung für {c.name}</p>
      {content}
    </>
  ));
  const shown = () => within(screen.getByRole("tabpanel")).queryByText("Warnung für Aloe");

  it("US-VAR-08 shows it when the plant is opened, and above the history too", async () => {
    setViewportWidth(360);
    show([card({ variegated: true })], { slots: { ...SLOTS, warning } });
    await screen.findByRole("heading", { level: 1, name: "Aloe" });
    expect(shown()).not.toBeNull();
    await userEvent.click(screen.getByRole("tab", { name: "Verlauf" }));
    expect(shown()).not.toBeNull();
    await userEvent.click(screen.getByRole("tab", { name: "Pflege" }));
    expect(shown()).toBeNull();
  });

  it("US-VAR-08 asks nothing for a plant that is not variegated", async () => {
    setViewportWidth(360);
    warning.mockClear();
    show([card()], { slots: { ...SLOTS, warning } });
    await screen.findByRole("heading", { level: 1, name: "Aloe" });
    expect(warning).not.toHaveBeenCalled();
    expect(shown()).toBeNull();
  });
});

describe("US-QS-30 'Pflanze archivieren' writes at once (US-BES-07)", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · offline the entry of the menu 'Mehr' says why and archives nothing", async () => {
    setViewportWidth(360);
    const onArchive = vi.fn(async () => null);
    show([card()], { onArchive });
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    goOffline();
    const item = screen.getByRole("menuitem", { name: /Pflanze archivieren/ });
    expectInactiveOffline(item);
    await userEvent.click(item);
    expect(onArchive).not.toHaveBeenCalled();
    goOnline();
    expect(item.hasAttribute("aria-disabled")).toBe(false);
  });
});
