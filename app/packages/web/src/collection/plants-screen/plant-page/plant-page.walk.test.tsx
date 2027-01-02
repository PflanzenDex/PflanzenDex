// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import type { ArchivedEntry, SpecimenCard } from "@pflanzendex/core";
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
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { FeaturesProvider } from "@/shared/data";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { walkState } from "@/shared/patterns/navigation/walk/walk-order";
import { LayerHost, useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import {
  discardInput,
  keepEditing,
  question,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { swipeSideways } from "@/shared/patterns/elements/side-swipe/side-swipe.test-helpers";
import { ARCHIVE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { EMPTY_DISTRIBUTION } from "../../insights/distribution-test-helpers";
import { fromArchiveState } from "../../archived/archived-list/from-archive";
import { pagesOf, summaryOf } from "../../specimens/tests/plants-test-helpers";
import { PlantsScreen } from "../plants-screen";
import type { PlantSlots } from "../plant-layers/layer-ids";

// US-QS-34: the neighbours of the plant page and of the archived plant page, walked in the order of the list the keeper
// came from, which the list passes with the entry that opens the page.

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => {
  setViewportWidth(360);
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const card = (id: string, name: string): SpecimenCard => ({
  id,
  name,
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
});
const CARDS = [card("e1", "Aloe"), card("e2", "Bogen"), card("e3", "Clivia")];
/** The order the list showed: not the order of the cards. */
const ORDER = ["e3", "e1", "e2"];
const ARCHIVED: ArchivedEntry = {
  id: "e9",
  name: "Alter Ficus",
  speciesName: "Birkenfeige",
  caughtAt: "2026-01-05",
  archivedAt: "2026-10-02",
  archivedReason: "eingegangen",
};

const SLOTS: PlantSlots = {
  growth: () => <p>Trend: stabil</p>,
  history: () => <p>Verlauf der Messungen</p>,
  care: () => <p>Behandlungen der Pflanze</p>,
  course: () => <p>Liste der Messungen</p>,
};

/** An inline form of the page that holds typed input. */
function Draft() {
  const [text, setText] = useState("");
  useUnsavedInput(text !== "");
  return <input aria-label="Grund" value={text} onChange={(e) => setText(e.target.value)} />;
}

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

type Extra = Partial<Parameters<typeof PlantsScreen>[0]>;
const LIST = "/collection?view=plants";
const plant = (id: string, search = ""): string => `/collection/plant/${id}${search}`;

/** The entry a list leaves when it opens the page of a plant. */
const opened = (id: string, order: readonly string[] = ORDER, search = ""): InitialEntry => ({
  pathname: plant(id),
  search,
  state: walkState(order, pushedState()),
});

type Setup = {
  extra?: Extra;
  at?: InitialEntry[];
  dir?: "rtl";
  cards?: SpecimenCard[];
  /** Props that change while the page shows, from a hook of the test. */
  useMore?: () => Extra;
};

function show({
  extra = {},
  at = [LIST, opened("e1")],
  dir,
  cards = CARDS,
  useMore = () => ({}),
}: Setup = {}) {
  const screenOf = (plantId?: string, more: Extra = {}) => (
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
        {...more}
      />
    </LayerHost>
  );
  function PlantRoute() {
    const more = useMore();
    return screenOf(useParams()["pageId"], more);
  }
  const main: ReactNode = (
    <main id="inhalt">
      <RouteFocus titleOf={() => "Sammlung"} />
      <Routes>
        <Route path="/collection" element={screenOf()} />
        <Route path="/collection/plant/:pageId" element={<PlantRoute />} />
        <Route path={ARCHIVE_PATH} element={<p>Archivliste</p>} />
      </Routes>
    </main>
  );
  return render(
    <MemoryRouter initialEntries={at} initialIndex={at.length - 1}>
      <AnnouncerProvider>
        <FeaturesProvider features={{}}>
          {dir ? <div dir={dir}>{main}</div> : main}
        </FeaturesProvider>
      </AnnouncerProvider>
      <Where />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId("address").textContent;
const step = () => screen.getByTestId("step").textContent;
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const next = () => screen.getByRole("button", { name: "Nächste Pflanze" });
const previous = () => screen.getByRole("button", { name: "Vorherige Pflanze" });
const noControls = () => {
  expect(screen.queryByRole("button", { name: "Nächste Pflanze" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Vorherige Pflanze" })).toBeNull();
};
const said = () =>
  [...document.querySelectorAll('[aria-live="polite"]')].map((node) => node.textContent).join(" ");
const notFound = (): void => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ error: { code: "specimen.not_found", text: "raw" } }, { status: 404 }),
    ),
  );
};

describe("US-QS-34 the neighbours of the plant page", () => {
  it("US-QS-34 two controls lead to the previous and the next plant, in the order the list showed", async () => {
    show();
    expect(title()).toContain("Aloe");
    await userEvent.click(next());
    expect(address()).toBe(plant("e2"));
    expect(title()).toContain("Bogen");
    await userEvent.click(previous());
    await userEvent.click(previous());
    expect(address()).toBe(plant("e3"));
    expect(title()).toContain("Clivia");
  });

  it("US-QS-34 a step replaces the entry, so one Back returns to the list", async () => {
    show();
    await userEvent.click(next());
    expect(step()).toBe("REPLACE");
    await userEvent.click(previous());
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(step()).toBe("POP");
    expect(address()).toBe(LIST);
  });

  it("US-QS-34 at the ends the control that leads out is disabled and a swipe does nothing", async () => {
    show({ at: [LIST, opened("e3")] });
    expect(previous().getAttribute("aria-disabled")).toBe("true");
    expect(next().getAttribute("aria-disabled")).toBeNull();
    swipeSideways(screen.getByText("Trend: stabil"), "right");
    await userEvent.click(previous());
    expect(address()).toBe(plant("e3"));
    cleanup();
    show({ at: [LIST, opened("e2")] });
    expect(next().getAttribute("aria-disabled")).toBe("true");
    swipeSideways(screen.getByText("Trend: stabil"), "left");
    await userEvent.click(next());
    expect(address()).toBe(plant("e2"));
  });

  it("US-QS-34 a swipe shows the neighbour like the control does", () => {
    show();
    swipeSideways(screen.getByText("Trend: stabil"), "left");
    expect(address()).toBe(plant("e2"));
    swipeSideways(screen.getByText("Trend: stabil"), "right");
    expect(address()).toBe(plant("e1"));
    expect(step()).toBe("REPLACE");
  });

  it("US-QS-34 SG-MOTION-10 a page mirrored right to left takes the swipe the other way", () => {
    show({ dir: "rtl" });
    swipeSideways(screen.getByText("Trend: stabil"), "right");
    expect(address()).toBe(plant("e2"));
  });

  it("US-QS-34 a swipe on the content of a tab shows the neighbour and never changes the tab", () => {
    show({ at: [LIST, opened("e1", ORDER, "?tab=verlauf")] });
    swipeSideways(screen.getByText("Verlauf der Messungen"), "left");
    expect(address()).toBe(plant("e2", "?tab=verlauf"));
    expect(screen.getByRole("tab", { name: "Verlauf" }).getAttribute("aria-selected")).toBe("true");
  });

  it("US-QS-34 the next plant keeps the chosen tab, opens it on its first part and starts at the top", async () => {
    show({ at: [LIST, opened("e1", ORDER, "?tab=pflege&teil=profil")] });
    await userEvent.click(next());
    expect(address()).toBe(plant("e2", "?tab=pflege"));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "instant" });
  });

  it("US-QS-34 the focus stays on the control that stepped and the live region says what shows", async () => {
    show();
    await userEvent.click(next());
    await waitFor(() => expect(said()).toContain("Bogen"));
    expect(document.activeElement).toBe(next());
    await userEvent.click(previous());
    await waitFor(() => expect(said()).toContain("Aloe"));
    expect(document.activeElement).toBe(previous());
  });

  it("US-QS-34 from 1024 px a step replaces the entry too and one Back returns", async () => {
    setViewportWidth(1024);
    show();
    await userEvent.click(next());
    expect(step()).toBe("REPLACE");
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(address()).toBe(LIST);
  });

  it("US-QS-34 a copied link has no list: no controls, and a swipe does nothing", () => {
    show({ at: [plant("e1")] });
    noControls();
    swipeSideways(screen.getByText("Trend: stabil"), "left");
    expect(address()).toBe(plant("e1"));
  });

  it("US-QS-34 a page opened from elsewhere (an entry without the list) has no controls", () => {
    show({ at: [LIST, { pathname: plant("e1"), state: pushedState() }] });
    noControls();
  });

  it("US-QS-34 the sub-pages have no neighbours and a swipe changes nothing", () => {
    for (const page of ["?page=verlauf", "?page=notes"]) {
      show({ at: [LIST, opened("e1", ORDER, page)] });
      noControls();
      swipeSideways(screen.getByRole("heading", { level: 1 }), "left");
      expect(address()).toBe(plant("e1", page));
      cleanup();
    }
  });

  it("US-QS-34 a plant that is gone since the list was opened shows that, and the walk goes on", async () => {
    notFound();
    show({ at: [LIST, opened("e1", ["e1", "gone", "e2"])] });
    await userEvent.click(next());
    const gone = "Diese Pflanze gibt es nicht in deiner Sammlung";
    expect(await screen.findByRole("heading", { name: gone })).toBeTruthy();
    expect(next()).toBeTruthy();
    await userEvent.click(next());
    expect(title()).toContain("Bogen");
    await userEvent.click(previous());
    await userEvent.click(await screen.findByRole("button", { name: "Vorherige Pflanze" }));
    expect(title()).toContain("Aloe");
  });

  it("US-QS-34 a plant that stays in the list only for its undo is no page of the walk", async () => {
    const held = CARDS.filter((c) => c.id === "e2").map((item) => ({
      key: item.id,
      group: "g",
      item,
      index: 1,
      result: "Archiviert",
      undoable: true,
    }));
    show({ at: [LIST], extra: { held } });
    await userEvent.click(screen.getByRole("link", { name: /^Aloe(\s|$)/ }));
    await userEvent.click(next());
    expect(title()).toContain("Clivia");
    expect(next().getAttribute("aria-disabled")).toBe("true");
  });

  it("US-QS-34 an archived plant in the order shows its archived page with the same controls", async () => {
    show({ extra: { archived: [ARCHIVED] }, at: [LIST, opened("e1", ["e1", "e9", "e2"])] });
    await userEvent.click(next());
    expect(title()).toContain("Alter Ficus");
    await userEvent.click(next());
    expect(title()).toContain("Bogen");
    await userEvent.click(previous());
    swipeSideways(screen.getByRole("heading", { level: 1 }), "right");
    expect(title()).toContain("Aloe");
  });

  it("US-QS-34 the archive list is walked from the archived page, and one Back returns to it", async () => {
    const second: ArchivedEntry = { ...ARCHIVED, id: "e8", name: "Alte Yucca" };
    show({
      extra: { archived: [ARCHIVED, second] },
      at: [
        ARCHIVE_PATH,
        { pathname: plant("e9"), state: walkState(["e9", "e8"], fromArchiveState()) },
      ],
    });
    expect(previous().getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(next());
    expect(title()).toContain("Alte Yucca");
    expect(next().getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: /^Zurück/ }));
    expect(step()).toBe("POP");
    expect(address()).toBe(ARCHIVE_PATH);
  });
});

describe("US-QS-34 a write on the plant page keeps the order of the list", () => {
  /** A control that opens a sheet which no part of the page has: the frame says so (US-QS-32). */
  function Opener() {
    const layer = useLayer("gibt-es-nicht");
    return (
      <button type="button" onClick={() => layer.openLayer()}>
        Blatt öffnen
      </button>
    );
  }
  // The page asks for its repot plan. It gets an answer at once: the notice waits while anything loads, and a request to
  // a host that does not exist can take seconds to fail.
  beforeEach(notFound);
  /** The notice shows once the page has stood still for a while, so the wait is longer than a test's usual one. */
  const close = async () =>
    userEvent.click(await screen.findByRole("button", { name: "Schließen" }, { timeout: 9000 }));

  it("US-QS-34 closing the notice of a sheet that does not exist leaves the controls", async () => {
    const extra = { slots: { ...SLOTS, history: () => <Opener /> } };
    show({ extra, at: [LIST, opened("e1", ORDER, "?tab=verlauf")] });
    await userEvent.click(screen.getByRole("button", { name: "Blatt öffnen" }));
    expect(address()).toContain("sheet=gibt-es-nicht");
    await close();
    // The close keeps the chosen tab of the plant (issue 3467), and the next plant opens on it.
    expect(address()).toBe(plant("e1", "?tab=verlauf"));
    await userEvent.click(next());
    expect(address()).toBe(plant("e2", "?tab=verlauf"));
  }, 15_000);

  it("US-QS-34 also when the entry itself names that sheet", async () => {
    show({ at: [LIST, opened("e1", ORDER, "?sheet=gibt-es-nicht")] });
    await close();
    expect(address()).toBe(plant("e1"));
    expect(next()).toBeTruthy();
  }, 15_000);

  it("US-QS-34 a change of tab keeps the order", async () => {
    show();
    await userEvent.click(screen.getByRole("tab", { name: "Pflege" }));
    await userEvent.click(next());
    expect(address()).toBe(plant("e2", "?tab=pflege"));
  });
});

describe("US-QS-34 SG-TYPE-05 the marker that the bar may cut stands uncut in the page", () => {
  const MARKER = "Südfenster neben dem Regal";
  const marked = { ...card("e1", `Aloe vera – ${MARKER}`), marker: MARKER };
  const cards = [marked, card("e2", "Bogen"), card("e3", "Clivia")];
  const line = (text = MARKER) => screen.queryByText(text, { selector: "p" });

  it("US-QS-34 a walked page with a marker opens with it, before the quick actions, and no heading", async () => {
    show({ cards, extra: { onMeasure: vi.fn() } });
    const found = line();
    expect(found).toBeTruthy();
    const measure = screen.getByRole("button", { name: /^Messen/ });
    const after = found?.compareDocumentPosition(measure) ?? 0;
    expect(after & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("heading", { name: MARKER })).toBeNull();
    await userEvent.click(next());
    expect(line()).toBeNull();
    await userEvent.click(previous());
    expect(line()).toBeTruthy();
    await waitFor(() => expect(said()).toContain(MARKER));
  });

  it("US-QS-34 a page without a list has no such line", () => {
    show({ cards, at: [plant("e1")] });
    expect(line()).toBeNull();
  });

  it("US-QS-34 the archived page shows its own name in the same place while it walks", () => {
    const extra = { archived: [ARCHIVED] };
    show({ extra, at: [LIST, opened("e9", ["e1", "e9"])] });
    expect(line("Alter Ficus")).toBeTruthy();
    cleanup();
    show({ extra, at: [plant("e9")] });
    expect(line("Alter Ficus")).toBeNull();
  });

  it("US-QS-34 SG-TOUCH-03 while Rückgängig has the room of the steps there are none and no swipe", async () => {
    const useMore = (): Extra => {
      const [offered, setOffered] = useState(true);
      const markUndo = {
        offered: (id: string) => offered && id === "e1",
        refusal: () => null,
        busy: false,
        takeBack: () => setOffered(false),
      };
      return { markUndo };
    };
    show({ cards, useMore });
    noControls();
    expect(line()).toBeTruthy();
    swipeSideways(screen.getByRole("heading", { level: 1 }), "left");
    expect(address()).toBe(plant("e1"));
    await userEvent.click(screen.getByRole("button", { name: /Rückgängig/ }));
    expect(next()).toBeTruthy();
    swipeSideways(screen.getByRole("heading", { level: 1 }), "left");
    expect(address()).toBe(plant("e2"));
  });
});

describe("US-QS-34 SG-FORM-06 a step never discards typed input without a question", () => {
  const care = { slots: { ...SLOTS, care: () => <Draft /> } };
  const typed = async () => {
    show({ extra: care, at: [LIST, opened("e1", ORDER, "?tab=pflege")] });
    const field = screen.getByRole("textbox", { name: "Grund" }) as HTMLInputElement;
    await userEvent.type(field, "Läuse");
    return field;
  };

  const keep = async () => {
    const dialog = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Weiter bearbeiten" }));
    await waitFor(() => expect(question()).toBeNull());
  };

  it("US-QS-34 the control asks first, and 'Weiter bearbeiten' keeps page, input and focus", async () => {
    const field = await typed();
    await userEvent.click(next());
    await keep();
    expect(address()).toBe(plant("e1", "?tab=pflege"));
    expect(field.value).toBe("Läuse");
    await waitFor(() => expect(document.activeElement).toBe(next()));
  });

  it("US-QS-34 a swipe asks too: 'Weiter bearbeiten' stays in the field, 'Eingabe verwerfen' steps", async () => {
    const field = await typed();
    swipeSideways(screen.getByRole("tabpanel"), "left");
    await keepEditing(field, "Läuse");
    swipeSideways(screen.getByRole("tabpanel"), "left");
    await discardInput();
    expect(address()).toBe(plant("e2", "?tab=pflege"));
  });

  it("US-QS-34 without typed input a step asks nothing", async () => {
    show({ extra: care, at: [LIST, opened("e1", ORDER, "?tab=pflege")] });
    await userEvent.click(next());
    expect(question()).toBeNull();
    expect(address()).toBe(plant("e2", "?tab=pflege"));
  });

  it("US-QS-34 a location picked but not set counts as typed input", async () => {
    show({
      extra: {
        locations: [
          { id: "s1", name: "Regal Süd" },
          { id: "s2", name: "Fensterbank" },
        ] as never,
        onLocate: vi.fn(),
      },
      at: [LIST, opened("e1", ORDER, "?tab=standort")],
    });
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    await userEvent.selectOptions(select, "s2");
    await userEvent.click(next());
    await keep();
    expect(select.value).toBe("s2");
    await userEvent.click(next());
    await discardInput();
    expect(address()).toBe(plant("e2", "?tab=standort"));
    const fresh = within(screen.getByRole("tabpanel")).getByRole("combobox") as HTMLSelectElement;
    expect(fresh.value).toBe("s1");
  });
});
