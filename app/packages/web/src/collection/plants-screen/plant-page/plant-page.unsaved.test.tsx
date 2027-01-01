// @vitest-environment jsdom
// US-QS-32, US-QS-34, SG-FORM-06, SG-NAV-05, issue 3467: every way out of the page of a plant asks before typed input is
// dropped, with the real router, the real location choice and the real tab link.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { flushSync } from "react-dom";
import { Route, Routes, useParams } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiError } from "@/shared/data";
import type { SpecimenCard } from "@pflanzendex/core";
import { FeaturesProvider } from "@/shared/data";
import { ReselectLink } from "@/shared/patterns/navigation/navigation/reselect-link/reselect-link";
import { LayerHost, useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  discardInput,
  keepEditing,
  question,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { ShortcutProvider } from "@/shared/platform/device/keyboard/shortcut-provider/shortcut-provider";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { EMPTY_DISTRIBUTION } from "../../insights/distribution-test-helpers";
import { pagesOf, summaryOf } from "../../specimens/tests/plants-test-helpers";
import type { PlantSlots } from "../plant-layers/layer-ids";
import { PlantsScreen } from "../plants-screen";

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
const LOCATIONS = [
  { id: "s1", name: "Regal Süd" },
  { id: "s2", name: "Fensterbank" },
] as never;

/** An inline form of the tab "Pflege" that holds typed input, as the treatment form does. */
function Draft() {
  const [text, setText] = useState("");
  useUnsavedInput(text !== "");
  return <input aria-label="Grund" value={text} onChange={(e) => setText(e.target.value)} />;
}

const SLOTS: PlantSlots = {
  growth: () => <p>Trend: stabil</p>,
  history: () => <p>Verlauf der Messungen</p>,
  care: () => <Draft />,
  course: () => <p>Liste der Messungen</p>,
};

type Archive = (card: SpecimenCard) => Promise<ApiError | null>;

/** The Sammlung with two plants; "Standort setzen" moves the plant, as the app does once the write is done. */
function Plants({ plantId, onArchive }: { plantId?: string | undefined; onArchive: Archive }) {
  const [cards, setCards] = useState([card("e1", "Aloe"), card("e2", "Bogen")]);
  return (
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
        onArchive={onArchive}
        locations={LOCATIONS}
        onLocate={(id: string) => {
          setCards((all) =>
            all.map((one) => (one.id === plantId ? { ...one, location: "Fensterbank" } : one)),
          );
          expect(id).toBeTruthy();
          return Promise.resolve(null);
        }}
        embedded
        slots={SLOTS}
        {...(plantId ? { plantId } : {})}
      />
    </LayerHost>
  );
}

const TARGETS = {
  search: "/collection/species",
  today: "/today",
  collection: "/collection",
  species: "/collection/species",
  wishlist: "/wishlist",
};
const HOME = { href: "/today", label: "Heute", icon: null };
const LIST = "/collection?view=plants";
const CARE = "/collection/plant/e1?tab=pflege";
const LOCATION = "/collection/plant/e1?tab=standort";

const onArchive = vi.fn<Archive>(async () => null);

function PlantRoute() {
  return <Plants plantId={useParams()["pageId"]} onArchive={onArchive} />;
}

const app = () =>
  render(
    <TransitionRouter>
      <ShortcutProvider mode="plain" targets={TARGETS}>
        <AnnouncerProvider>
          <FeaturesProvider features={{}}>
            <ReselectLink item={HOME} className={() => ""}>
              Heute
            </ReselectLink>
            <Routes>
              <Route path="/today" element={<p>Heutige Aufgaben</p>} />
              <Route path="/collection" element={<Plants onArchive={onArchive} />} />
              <Route path="/collection/plant/:pageId" element={<PlantRoute />} />
            </Routes>
          </FeaturesProvider>
        </AnnouncerProvider>
      </ShortcutProvider>
    </TransitionRouter>,
  );

const where = () => window.location.pathname + window.location.search;
const arrived = (address: string) => waitFor(() => expect(where()).toBe(address));
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const tab = (name: string) => screen.getByRole("tab", { name });
const systemBack = () => act(async () => window.history.back());
const shortcut = async (key: string) => {
  (document.activeElement as HTMLElement).blur();
  await userEvent.keyboard(key);
};
const asked = () => screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Grund" });
const select = () => screen.getByRole<HTMLSelectElement>("combobox");
const type = async () => {
  await userEvent.type(field(), "Läuse");
  return field();
};

/** Opens the page of the plant as the keeper does: from the list, then the tab. */
async function open(tabName: "Pflege" | "Standort" | null = "Pflege") {
  window.history.replaceState(null, "", LIST);
  app();
  await userEvent.click(await screen.findByRole("link", { name: /Aloe/ }));
  await screen.findByRole("tablist");
  if (tabName) await userEvent.click(tab(tabName));
}

beforeEach(() => {
  setViewportWidth(360);
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  // The parts of the page that ask the server are answered at once: the notice of an unknown view waits while anything loads.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ error: { code: "specimen.not_found", text: "raw" } }, { status: 404 }),
    ),
  );
  onArchive.mockReset();
  onArchive.mockImplementation(async () => null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The ways out of the page with typed input, where each one leads, and what has the focus after "Weiter bearbeiten". */
const WAYS = [
  { way: "the chevron", leave: () => press("Zurück zur Sammlung"), to: LIST },
  { way: "system Back", leave: () => systemBack(), to: LIST },
  {
    way: "a tab of the bar",
    leave: () => userEvent.click(screen.getByRole("link", { name: "Heute" })),
    to: "/today",
  },
  { way: 'the shortcut "h"', leave: () => shortcut("h"), to: "/today" },
  {
    way: "a tab of the page",
    leave: () => userEvent.click(tab("Überblick")),
    to: "/collection/plant/e1?tab=ueberblick",
  },
  {
    way: "the next plant",
    leave: () => press("Nächste Pflanze"),
    to: "/collection/plant/e2?tab=pflege",
  },
] as const;

describe.each(WAYS)("US-QS-32 · SG-FORM-06 the plant page left by $way", ({ leave, to }) => {
  it("US-QS-32 · issue 3467 asks with typed input, keeps it, and leaves after a discard", async () => {
    await open();
    await type();
    await leave();
    await asked();
    await userEvent.click(within(await asked()).getByRole("button", { name: "Weiter bearbeiten" }));
    await waitFor(() => expect(question()).toBeNull());
    expect(where()).toBe(CARE);
    expect(field().value).toBe("Läuse");
    await leave();
    await discardInput();
    await arrived(to);
    expect(question()).toBeNull();
  });

  it("US-QS-32 · issue 3467 asks nothing with an untouched form", async () => {
    await open();
    await leave();
    await arrived(to);
    expect(question()).toBeNull();
  });
});

describe("US-QS-32 · SG-FORM-06 the location picked but not set", () => {
  const pick = async () => {
    await open("Standort");
    await userEvent.selectOptions(select(), "s2");
  };

  it.each(WAYS.filter((one) => one.way !== "the next plant"))(
    "US-QS-32 · issue 3467 asks before $way drops it",
    async ({ leave }) => {
      await pick();
      const chosen = select();
      await leave();
      await userEvent.click(
        within(await asked()).getByRole("button", { name: "Weiter bearbeiten" }),
      );
      await waitFor(() => expect(question()).toBeNull());
      expect(where()).toBe(LOCATION);
      expect(chosen.isConnected).toBe(true);
      expect(chosen.value).toBe("s2");
    },
  );

  it("US-QS-32 · issue 3467 asks nothing once it is set", async () => {
    await pick();
    await press(/Standort setzen/);
    await press("Zurück zur Sammlung");
    await arrived(LIST);
    expect(question()).toBeNull();
  });
});

describe("US-QS-32 · SG-FORM-06 the tab of the page by keyboard", () => {
  it("US-QS-32 · issue 3467 an arrow key asks; 'Weiter bearbeiten' keeps tab, input and focus", async () => {
    await open();
    await type();
    const care = tab("Pflege");
    care.focus();
    await userEvent.keyboard("{ArrowLeft}");
    await userEvent.click(within(await asked()).getByRole("button", { name: "Weiter bearbeiten" }));
    await waitFor(() => expect(question()).toBeNull());
    expect(where()).toBe(CARE);
    expect(care.getAttribute("aria-selected")).toBe("true");
    expect(field().value).toBe("Läuse");
    await waitFor(() => expect(document.activeElement).toBe(care));
  });

  it("US-QS-32 · issue 3467 the shown tab tapped again asks nothing", async () => {
    await open();
    await type();
    await userEvent.click(tab("Pflege"));
    expect(question()).toBeNull();
    expect(field().value).toBe("Läuse");
  });
});

describe("US-QS-32 · SG-FORM-06 the plant page opened by its address", () => {
  const direct = async () => {
    window.history.replaceState(null, "", CARE);
    app();
    await screen.findByRole("tablist");
  };

  it("US-QS-32 · issue 3467 system Back asks, the input stays, a discard leads to the list", async () => {
    await direct();
    const typed = await type();
    await systemBack();
    await keepEditing(typed, "Läuse");
    expect(where()).toBe(CARE);
    await systemBack();
    await discardInput();
    await arrived(LIST);
  });

  it("US-QS-32 · issue 3467 the chevron asks and leads to the list", async () => {
    await direct();
    const typed = await type();
    await press("Zurück zur Sammlung");
    await userEvent.click(within(await asked()).getByRole("button", { name: "Weiter bearbeiten" }));
    await waitFor(() => expect(question()).toBeNull());
    expect(typed.value).toBe("Läuse");
    // The focus returns to the control that was used (WCAG 2.4.3).
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("aria-label")).toBe("Zurück zur Sammlung"),
    );
    await press("Zurück zur Sammlung");
    await discardInput();
    await arrived(LIST);
  });

  it("US-QS-32 · issue 3467 system Back right after the first input asks", async () => {
    await direct();
    await act(async () => {
      const popped = new Promise((done) =>
        window.addEventListener("popstate", done, { once: true }),
      );
      fireEvent.input(field(), { target: { value: "Läuse" } });
      flushSync(() => undefined);
      window.history.back();
      await popped;
    });
    await asked();
    expect(where()).toBe(CARE);
  });
});

describe("US-QS-32 · SG-FORM-06 archiving with typed input", () => {
  const archive = async () => {
    await press("Mehr");
    await userEvent.click(screen.getByRole("menuitem", { name: "Pflanze archivieren" }));
  };

  it("US-QS-32 · issue 3467 asks before it writes", async () => {
    await open();
    const typed = await type();
    await archive();
    await userEvent.click(within(await asked()).getByRole("button", { name: "Weiter bearbeiten" }));
    await waitFor(() => expect(question()).toBeNull());
    expect(typed.value).toBe("Läuse");
    expect(onArchive).not.toHaveBeenCalled();
    await archive();
    await discardInput();
    await arrived(LIST);
    expect(onArchive).toHaveBeenCalledTimes(1);
  });

  it("US-QS-32 · issue 3467 untouched, the write and the step to the list ask nothing", async () => {
    await open();
    await archive();
    await arrived(LIST);
    expect(question()).toBeNull();
  });

  it("US-QS-32 · issue 3467 after a refusal the input is guarded again", async () => {
    onArchive.mockImplementation(async () => ({ code: "specimen.not_found", text: "raw" }));
    await open();
    await type();
    await archive();
    await discardInput();
    await screen.findByText("Die Pflanze konnte nicht archiviert werden.");
    await press("Zurück zur Sammlung");
    await asked();
    expect(where()).toBe(CARE);
  });
});

describe("US-QS-32 · SG-NAV-09 the notice of an unknown view on the plant page", () => {
  it("US-QS-32 · issue 3467 closing it keeps the tab and the typed input", async () => {
    window.history.replaceState(null, "", `${LOCATION}&sheet=gibt-es-nicht`);
    app();
    await screen.findByRole("tablist");
    await userEvent.selectOptions(select(), "s2");
    const chosen = select();
    // The notice waits for a layer that may still be on its way (`UNKNOWN_SHEET_HOLD_MS`), so this test takes longer.
    await userEvent.click(
      await screen.findByRole("button", { name: "Schließen" }, { timeout: 9000 }),
    );
    await arrived(LOCATION);
    expect(question()).toBeNull();
    expect(chosen.isConnected).toBe(true);
    expect(chosen.value).toBe("s2");
  }, 15_000);
});
