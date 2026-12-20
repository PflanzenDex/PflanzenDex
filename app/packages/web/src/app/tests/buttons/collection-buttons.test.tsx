// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import type { ArchivedEntry, SpecimenCard, SpecimenHint } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Button } from "@/shared/ui/button";
import { FeaturesProvider } from "@/shared/data";
import { ViewMenu } from "../../destinations/collection-area/view-menu/view-menu";
import { ArchivedList } from "../../../collection/archived/archived-list/archived-list";
import { ArchivedPlantPage } from "../../../collection/archived/archived-plant/archived-plant";
import { Row as CareProfileRow } from "../../../collection/care-profile/sections/care-profile-fields/care-profile-row/care-profile-row";
import { EMPTY_DISTRIBUTION } from "../../../collection/insights/distribution-test-helpers";
import { LocateControl } from "../../../collection/markers/locate/locate-control/locate-control";
import { RepotPlanSection } from "../../../collection/markers/repot/repot-plan/repot-plan";
import { PLAN } from "../../../collection/markers/repot/repot-plan/repot-test-helpers/repot-test-helpers";
import { DifficultyPage } from "../../../collection/other-pages/difficulty-page/difficulty-page";
import { HintCard } from "../../../collection/other-pages/hints-page/hint-card/hint-card";
import { PlantLocation } from "../../../collection/plants-screen/plant-layers/plant-layer/plant-location/plant-location";
import { PlantOverview } from "../../../collection/plants-screen/plant-layers/plant-layer/plant-overview/plant-overview";
import { QuickActions } from "../../../collection/plants-screen/plant-layers/plant-layer/plant-overview/quick-actions/quick-actions";
import { PlantsScreen } from "../../../collection/plants-screen/plants-screen";
import { pagesOf, summaryOf } from "../../../collection/specimens/tests/plants-test-helpers";
import { filledIn, hasOwnBorder, isFilled, isNeutral, isPlain, isTinted } from "./button-roles";

// US-QS-32 (SG-BTN-01, SG-BTN-02, SG-COLOR-02), FX-39 sweep 1: the buttons of "Sammlung" are filled, tinted or plain, a row
// that opens a view or a layer is neutral, and a view has at most one filled button. The outline look is the tinted look, so
// a call site that moved is proved by the role it has now.
beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => setViewportWidth(360));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const inRouter = (ui: ReactElement, url = "/") =>
  render(<MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>);
const button = (name: string | RegExp) => screen.getByRole("button", { name });

const card: SpecimenCard = {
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
};

describe("US-QS-32 · SG-BTN-01 the archive: the row holds no button, the page of the plant one tinted action", () => {
  const entry: ArchivedEntry = {
    id: "z1",
    name: "Aloe",
    speciesName: "Aloe vera",
    caughtAt: "2026-09-01",
    archivedAt: "2026-10-05",
    archivedReason: "verkauft",
  };

  it("US-QS-32 · F-0128 the row of an archived plant is one link and holds no button, so no filled, tinted or plain button crowds it", () => {
    inRouter(<ArchivedList entries={[entry]} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/collection/plant/z1");
    expect(filledIn(document.body)).toHaveLength(0);
  });

  it("US-QS-32 'Pflanze wiederherstellen' is the one tinted action of the page of an archived plant, and the page has no filled button", () => {
    inRouter(
      <ArchivedPlantPage
        entry={entry}
        onBack={vi.fn()}
        onRestore={() => Promise.resolve(true)}
        onCatchDate={vi.fn()}
      />,
    );
    expect(isTinted(button("Pflanze wiederherstellen"))).toBe(true);
    expect(filledIn(document.body)).toHaveLength(0);
  });
});

describe("US-QS-32 · SG-BTN-02 the care profile row: the reset to the catalog is plain", () => {
  it("US-QS-32 each field row carries one plain reset, never a filled or tinted one", () => {
    render(
      <CareProfileRow
        label="Gießen"
        species="Aloe vera"
        catalog="alle 10 Tage"
        hasOwn
        busy={false}
        onReset={vi.fn()}
      >
        <p>Feld</p>
      </CareProfileRow>,
    );
    const reset = button("Auf Katalog zurücksetzen: Gießen (Aloe vera)");
    expect(isPlain(reset)).toBe(true);
    expect(filledIn(document.body)).toHaveLength(0);
  });
});

describe("US-QS-32 · SG-BTN-01 the location control: the next step is tinted, the write is the one filled button", () => {
  it("US-QS-32 without a location 'Standorte verwalten' is the one tinted action and nothing is filled", () => {
    render(
      <LocateControl
        specimenName="Aloe"
        locations={[]}
        busy={false}
        onLocate={vi.fn()}
        onCreateLocation={vi.fn()}
      />,
    );
    expect(isTinted(button("Standorte verwalten"))).toBe(true);
    expect(filledIn(document.body)).toHaveLength(0);
  });

  it("US-QS-32 with locations 'Standort setzen' is the only filled button", () => {
    render(
      <LocateControl
        specimenName="Aloe"
        locations={[{ id: "s1", name: "Regal", lightZoneId: null, kind: "indoor" }]}
        busy={false}
        onLocate={vi.fn()}
        onCreateLocation={vi.fn()}
      />,
    );
    expect(filledIn(document.body).map((b) => b.getAttribute("aria-label"))).toEqual([
      "Standort setzen: Aloe",
    ]);
  });
});

describe("US-QS-32 · SG-BTN-01 the hint card: the way to the fix is a tinted action", () => {
  const hint = (kind: SpecimenHint["kind"]): SpecimenHint => ({
    kind,
    specimenId: "e1",
    specimenName: "Aloe",
    locationId: null,
    text: "Aloe braucht einen Schritt.",
    nextAction: "Mach den Schritt.",
  });

  it("US-QS-32 'Zur Sammlung' and 'Standorte verwalten' are tinted, and the card has no filled button", () => {
    for (const [kind, label] of [
      ["species_missing", "Zur Sammlung"],
      ["location_without_zone", "Standorte verwalten"],
    ] as const) {
      render(
        <HintCard
          host
          hint={hint(kind)}
          locations={[]}
          busy={false}
          onOpen={vi.fn()}
          onLocate={vi.fn()}
        />,
      );
      expect(isTinted(button(label)), label).toBe(true);
      expect(filledIn(document.body), label).toHaveLength(0);
      cleanup();
    }
  });
});

describe("US-QS-32 · SG-BTN-01 the plant layer: one tinted action, plain openers, one filled action", () => {
  it("US-QS-32 · SG-BTN-01 · SG-COLOR-02 · m8 on the overview 'Behandeln' is a tinted button, 'Notizen' the one neutral row with a chevron, and no control of the overview is filled", () => {
    inRouter(
      <LayerHost>
        <PlantOverview
          card={card}
          access={{ api: "http://api", token: async () => "tok" }}
          onTreat={vi.fn()}
        />
      </LayerHost>,
    );
    const treat = button("Behandeln");
    const notes = screen.getByRole("link", { name: "Notizen" });
    expect(isTinted(treat)).toBe(true);
    expect(treat.querySelector("svg")).toBeNull();
    expect(isNeutral(notes)).toBe(true);
    expect(notes.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(filledIn(document.body)).toHaveLength(0);
  });

  it("US-QS-32 · issue 2424 in the quick actions 'Messen' is the one filled button, 'Gießen' and 'Foto' are tinted", () => {
    inRouter(
      <QuickActions
        card={card}
        onMeasure={vi.fn()}
        onPhoto={vi.fn()}
        water={
          <Button type="button" variant="tinted">
            Gießen
          </Button>
        }
      />,
    );
    expect(isTinted(button("Gießen"))).toBe(true);
    expect(isTinted(button("Foto: Aloe"))).toBe(true);
    expect(filledIn(document.body).map((b) => b.getAttribute("aria-label"))).toEqual([
      "Messen: Aloe",
    ]);
  });

  it("US-QS-32 · SG-BTN-02 on 'Standort' both actions are tinted: the one filled button of the page stays 'Messen' of the quick actions", () => {
    inRouter(
      <PlantLocation
        card={card}
        locations={[{ id: "s1", name: "Regal", lightZoneId: null, kind: "indoor" }]}
        busy={false}
        onLocate={vi.fn()}
        onLightZone={vi.fn()}
        onManage={vi.fn()}
      />,
    );
    expect(isTinted(button("Lichtzone ändern: Aloe"))).toBe(true);
    expect(isTinted(button("Standort setzen: Aloe"))).toBe(true);
    expect(filledIn(document.body)).toHaveLength(0);
  });

  it("US-QS-32 on 'Umtopfen' the action is tinted, and the part has no filled button", () => {
    inRouter(
      <LayerHost>
        <RepotPlanSection
          card={card}
          plan={{
            status: "ready",
            value: PLAN,
            error: undefined,
            offline: false,
            placeholder: false,
            refreshing: false,
            retry: vi.fn(),
          }}
          access={{ api: "http://api", token: async () => "tok" }}
          onRepot={vi.fn()}
        />
      </LayerHost>,
    );
    expect(isTinted(button("Umtopfen eintragen"))).toBe(true);
    expect(filledIn(document.body)).toHaveLength(0);
  });
});

describe("US-QS-32 · SG-COLOR-02 the menu 'Ansicht': a tinted trigger, neutral entries, no filled button", () => {
  const open = async (url: string, view: "plants" | "species") => {
    inRouter(
      <FeaturesProvider features={{ pot_labels: true }}>
        <ViewMenu view={view} />
      </FeaturesProvider>,
      url,
    );
    const trigger = button("Ansicht");
    await userEvent.click(trigger);
    return { trigger, menu: await screen.findByRole("menu", { name: "Ansicht" }) };
  };

  it("US-QS-32 the trigger is a tinted button (SG-BTN-01) and the open menu holds no filled button", async () => {
    const { trigger, menu } = await open("/?view=plants&group=location", "plants");
    expect(isTinted(trigger)).toBe(true);
    expect(isFilled(trigger)).toBe(false);
    expect(filledIn(menu)).toHaveLength(0);
  });

  it("US-QS-32 the chosen entry shows the check mark of the icon set, the others keep its room without showing it (SG-CTRL-02, SG-ICON-01)", async () => {
    const { menu } = await open("/?view=plants&group=location", "plants");
    const chosen = within(menu).getByRole("menuitemradio", { name: "Nach Standort" });
    const other = within(menu).getByRole("menuitemradio", { name: "Alle" });
    expect(chosen.getAttribute("aria-checked")).toBe("true");
    expect(chosen.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(chosen.querySelector("svg")?.getAttribute("class")).toContain("opacity-100");
    expect(other.querySelector("svg")?.getAttribute("class")).toContain("opacity-0");
    expect(isNeutral(chosen) && isNeutral(other)).toBe(true);
  });

  it("US-QS-32 the order of the species is the same menu with its own entries and no secondary list", async () => {
    const { menu } = await open("/?view=species", "species");
    expect(within(menu).getAllByRole("menuitemradio")).toHaveLength(2);
    expect(within(menu).queryByRole("menuitem")).toBeNull();
  });
});

describe("US-QS-32 · SG-COLOR-02 'Sammlung': the list holds no archive opener, the zones layer ends in a neutral row", () => {
  const cards = [card];
  const archived: ArchivedEntry[] = [
    {
      id: "z1",
      name: "Efeu",
      speciesName: "Hedera helix",
      caughtAt: null,
      archivedAt: "2026-10-05",
      archivedReason: "verkauft",
    },
  ];
  const screenAt = (url: string) =>
    inRouter(
      <LayerHost>
        <PlantsScreen
          cards={cards}
          plants={pagesOf(cards)}
          summary={summaryOf(cards)}
          distribution={EMPTY_DISTRIBUTION.distribution}
          archived={archived}
          photoAccess={{ api: "http://api", token: async () => "tok" }}
          onSpeciesChoose={vi.fn()}
          onManage={vi.fn()}
          onRestore={vi.fn()}
          onArchivedCatchDate={vi.fn()}
          slots={{}}
        />
      </LayerHost>,
      url,
    );

  it("US-QS-32 the list holds no archive button (the menu Ansicht opens it), and the add action is the one filled button of the screen", async () => {
    screenAt("/");
    await screen.findByRole("list", { name: "Pflanzen" });
    expect(screen.queryByRole("button", { name: /^Archiv/ })).toBeNull();
    expect(filledIn(document.body).map((b) => b.getAttribute("aria-label"))).toEqual([
      "Pflanze anlegen",
    ]);
  });

  it("US-QS-32 in the layer 'Lichtzonen' the way to the management is a neutral row with a chevron", async () => {
    screenAt("/?sheet=zones");
    const dialog = await screen.findByRole("dialog", { name: "Lichtzonen" });
    const manage = within(dialog).getByRole("button", {
      name: "Standorte und Lichtzonen verwalten",
    });
    expect(isNeutral(manage)).toBe(true);
    expect(manage.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(filledIn(dialog)).toHaveLength(0);
  });
});

describe("US-QS-32 · SG-COLOR-02 the species comparison: every entry is a neutral row with a chevron", () => {
  const zone = {
    id: "z2",
    name: "Zone 2",
    luxCeiling: 15000,
    ppfd: 300,
    sortOrder: 1,
    daylight: false,
  };
  const row = (id: string, name: string) => ({
    speciesId: id,
    speciesName: name,
    botanicalName: `${name} botanica`,
    zone,
    wateringHint: "alle 10 Tage",
    substrate: "Humus",
    pruning: "selten",
    successCriteria: "Neue Blätter wachsen aufrecht.",
    difficulty: 1,
  });

  it("US-QS-32 the entries carry no green fill and no border, show the chevron icon, and the page has no filled button", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        Promise.resolve(
          new Response(
            JSON.stringify({ rows: [row("sp1", "Bogenhanf"), row("sp2", "Gummibaum")] }),
            {
              status: 200,
            },
          ),
        ),
      ),
    );
    inRouter(<DifficultyPage api="http://api" token={async () => "tok"} />);
    const entries = await screen.findAllByRole("button", { name: /^Vergleichswerte: / });
    expect(entries).toHaveLength(2);
    for (const entry of entries) {
      expect(isNeutral(entry)).toBe(true);
      expect(hasOwnBorder(entry)).toBe(false);
      // The row is an object row (issue 2298): its first icon is the drawn placeholder, so the chevron is found by its own mark.
      expect(entry.querySelector("svg.lucide-chevron-right")?.getAttribute("aria-hidden")).toBe(
        "true",
      );
    }
    await waitFor(() => expect(filledIn(document.body)).toHaveLength(0));
  });

  it("US-QS-32 in the layer of a species the way to the profile is tinted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              // A value that is missing folds into a line with the next step: here the way to the profile (P-09).
              rows: [
                { ...row("sp1", "Bogenhanf"), zone: null, wateringHint: null, substrate: null },
              ],
            }),
            { status: 200 },
          ),
        ),
      ),
    );
    inRouter(<DifficultyPage api="http://api" token={async () => "tok"} />, "/?sheet=compare-sp1");
    const dialog = await screen.findByRole("dialog", { name: "Bogenhanf" });
    expect(isTinted(within(dialog).getByRole("link", { name: "Artprofil öffnen" }))).toBe(true);
    expect(filledIn(dialog)).toHaveLength(0);
    expect(isFilled(within(dialog).getByRole("link", { name: "Artprofil öffnen" }))).toBe(false);
    await userEvent.keyboard("{Escape}");
  });
});
