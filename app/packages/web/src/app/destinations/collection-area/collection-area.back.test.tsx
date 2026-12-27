// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from "react-router";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ArchivedEntry, SpecimenCard } from "@pflanzendex/core";
import { CollectionArea } from "./collection-area";
import { EMPTY_DISTRIBUTION } from "../../../collection/insights/distribution-test-helpers";
import { answerCardRead } from "../../../collection/specimens/tests/cards-fake";
import {
  openArchive,
  openPlant,
  openTab,
  plantPage,
} from "../../../collection/specimens/tests/plants-test-helpers";
import {
  GUARD,
  stateFlag,
} from "../../../collection/plants-screen/plant-layers/plant-forms/address/form-address";

// US-QS-32 (FX-44, issue 1983, owner answers Q-46 and Q-32): a form of a plant is opened above the plant's layer, so the
// "Abbrechen" (the form is a sheet with no back chevron) and the system Back all return to the plant on the tab the form was opened from.
// A save returns there too. The archive has no form since issue 2436: it runs at once from the menu "Mehr" (US-BES-07).

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const card = {
  id: "e1",
  name: "Bogenhanf",
  speciesName: "Bogenhanf",
  status: "plant",
  location: null,
  lightZone: null,
  caughtAt: "2026-10-03",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  moreTreatments: 0,
};
const emptyView = {
  specimenId: "e1",
  growthMeasure: null,
  measurements: [],
  last: null,
  lastRating: null,
  growth: { count: 0, ratePerYear: null, trend: null, signal: null },
};
const repotPlan = {
  specimenId: "e1",
  status: "plant",
  hidden: true,
  equipmentOff: true,
  freePots: [],
  currentPot: null,
  lastRepot: null,
};
/** The marker field, by its label (the form and the field share the word). */
const MARKER_FIELD = /^Kennzeichen(?: \(optional\))?$/;
/** The archived plant of the Archiv layer: its catch date is the one form that opens from there. */
const ARCHIVED: ArchivedEntry = {
  id: "e9",
  name: "Alter Ficus",
  speciesName: "Birkenfeige",
  caughtAt: "2026-01-05",
  archivedAt: "2026-10-02",
  archivedReason: "eingegangen",
};
/** The writes of a plant that answer with its row. */
const WRITE =
  /^\/specimens\/(?:e1\/(?:marker|catch-date|repot|light-zone|archive)|e9\/catch-date)$/;

beforeAll(async () => {
  await Promise.all([
    import("../../../collection/collection-page/collection-page"),
    import("../../../care/measure/measure-page/measure-page"),
    import("@/shared/ui/sheet.panel"),
    import("@/shared/platform/routing/route-focus/focus-moves"),
    import("../../../care/plant-detail/plant-growth/plant-growth"),
    import("../../../monitoring/watering/water-action/water-action"),
  ]);
}, 30_000);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * The API of one plant with every write the forms send; `saves` collects the paths written. `archivedAfterMs` answers the list
 * of the archive late, as a slow network does: the read of a plant that is archived (not found) is then back first.
 */
function stubPlantApi(saves: string[] = [], archived: ArchivedEntry[] = [], archivedAfterMs = 0) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/locations") return response(200, { locations: [] });
      if (path === "/light-zones") return response(200, { zones: [] });
      if (path === "/specimens/archived") {
        if (archivedAfterMs > 0) await new Promise((done) => setTimeout(done, archivedAfterMs));
        return response(200, { archived });
      }
      if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
      if (path === "/specimens/e1/measurements") return response(200, emptyView);
      if (path === "/specimens/e1/repot-plan") return response(200, repotPlan);
      if (path === "/specimens/e1/watering") return response(200, { lastWateredOn: null });
      if (init?.method === "POST" && WRITE.test(path)) {
        saves.push(path);
        return response(200, { ...card, name: "Bogenhanf – rot" });
      }
      return answerCardRead(new URL(String(url)), [card as SpecimenCard]) ?? response(404, {});
    }),
  );
}

/** The address of the render and the navigator of its router, so a test can press Back. */
const route: {
  navigate: NavigateFunction | null;
  pathname: string;
  search: string;
  guarded: boolean;
} = {
  navigate: null,
  pathname: "",
  search: "",
  guarded: false,
};
function Address() {
  const navigate = useNavigate();
  const location = useLocation();
  route.navigate = navigate;
  route.pathname = location.pathname;
  route.search = location.search;
  useLayoutEffect(() => {
    route.guarded = stateFlag(location.state, GUARD);
  }, [location]);
  return null;
}
const back = () => act(() => route.navigate?.(-1));
const forward = () => act(() => route.navigate?.(1));
// Leaves the typed field before a Back, as a tap elsewhere does: the blur runs the form's validation inside act, where
// React expects the update it makes. The guard asks about the typed value, not about the focus.
const leaveField = () => act(() => (document.activeElement as HTMLElement | null)?.blur());

function renderAt(entry: string) {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Address />
      <CollectionArea api="http://api" token={async () => "tok"} onSpeciesChoose={() => {}} />
    </MemoryRouter>,
  );
}

/** One form of a plant: where it is opened from (a tab and the control there), its heading and the way it is saved. */
type FormCase = {
  kind: string;
  tab: { label: string; value: string };
  /** The menu item of "Mehr" or the button of the tab that opens the form. */
  open: { menu: string } | { button: string };
  heading: string;
  /** The button that saves; the measure view has no "Abbrechen" and stays open after a save. */
  save: string | null;
  cancel: boolean;
};
const OVERVIEW = { label: "Überblick", value: "ueberblick" };
const HISTORY = { label: "Verlauf", value: "verlauf" };
const CARE = { label: "Pflege", value: "pflege" };
const LOCATION = { label: "Standort", value: "standort" };
const FORMS: FormCase[] = [
  {
    kind: "measure",
    tab: OVERVIEW,
    open: { button: "Messen: Bogenhanf" },
    heading: "Messen",
    save: null,
    cancel: false,
  },
  {
    kind: "marker",
    tab: HISTORY,
    open: { menu: "Kennzeichen ändern" },
    heading: "Kennzeichen",
    save: "Kennzeichen sichern",
    cancel: true,
  },
  {
    kind: "catch-date",
    tab: CARE,
    open: { menu: "Fangdatum ändern" },
    heading: "Fangdatum",
    save: "Fangdatum sichern",
    cancel: true,
  },
  {
    kind: "repot",
    tab: CARE,
    open: { menu: "Umtopfen eintragen" },
    heading: "Pflanze umtopfen",
    save: "Sichern",
    cancel: true,
  },
  {
    kind: "light-zone",
    tab: LOCATION,
    open: { button: "Lichtzone ändern: Bogenhanf" },
    heading: "Lichtzone",
    save: "Lichtzone sichern",
    cancel: true,
  },
];
const FORM_NAMES = FORMS.map((f) => [f.kind, f] as const);
const SAVING = FORMS.filter((f) => f.save !== null).map((f) => [f.kind, f] as const);

/** Opens the layer of Bogenhanf on the tab of the form and then the form (US-QS-32). */
async function openFormFromLayer(form: FormCase) {
  await screen.findByRole("link", { name: /^Bogenhanf(\s|$)/ }, { timeout: 5_000 });
  await openPlant("Bogenhanf");
  if (form.tab.value !== OVERVIEW.value) await openTab(form.tab.label);
  const layer = await plantPage("Bogenhanf");
  if ("menu" in form.open) {
    await userEvent.click(within(layer).getByRole("button", { name: "Mehr" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: form.open.menu }));
  } else {
    await userEvent.click(within(layer).getByRole("button", { name: form.open.button }));
  }
  await screen.findByRole("heading", { name: form.heading }, { timeout: 5_000 });
  expect(route.search).toContain(`form=${form.kind}`);
}

/** The plant layer is open again on the tab the form came from, and no form is in the address. */
async function expectPlantLayer(tab: FormCase["tab"]) {
  await waitFor(() => expect(route.pathname).toBe("/collection/plant/e1"), { timeout: 5_000 });
  expect(route.search).not.toContain("form=");
  if (tab.value !== OVERVIEW.value) expect(route.search).toContain(`tab=${tab.value}`);
  expect(
    await screen.findByRole("tab", { name: tab.label, selected: true }, { timeout: 5_000 }),
  ).toBeTruthy();
}

describe("US-QS-32 a form of a plant leads back to the plant, on the tab it was opened from", () => {
  it.each(FORM_NAMES)(
    "US-QS-32 %s: the chevron is named after the plant and returns to the plant layer on its tab",
    async (_kind, form) => {
      stubPlantApi();
      renderAt("/collection?view=plants");
      await openFormFromLayer(form);
      await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
      await expectPlantLayer(form.tab);
    },
    15_000,
  );

  it.each(FORM_NAMES)(
    "US-QS-32 %s: the system Back returns to the plant layer on its tab",
    async (_kind, form) => {
      stubPlantApi();
      renderAt("/collection?view=plants");
      await openFormFromLayer(form);
      back();
      await expectPlantLayer(form.tab);
    },
    15_000,
  );

  it.each(FORM_NAMES.filter(([, form]) => form.cancel))(
    "US-QS-32 %s: Abbrechen returns to the plant layer on its tab",
    async (_kind, form) => {
      stubPlantApi();
      renderAt("/collection?view=plants");
      await openFormFromLayer(form);
      await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
      await expectPlantLayer(form.tab);
    },
    15_000,
  );

  it("US-QS-32 Back from the plant layer, which a form was opened from, then leaves to the list", async () => {
    stubPlantApi();
    renderAt("/collection?view=plants");
    await openFormFromLayer(FORMS[1] as FormCase);
    back();
    await expectPlantLayer(HISTORY);
    back();
    await waitFor(() => expect(route.pathname).toBe("/collection"));
    expect(route.search).not.toContain("form=");
  }, 15_000);

  it.each(SAVING)(
    "US-QS-32 · Q-32 %s: a save returns to the plant layer, where the value shows",
    async (_kind, form) => {
      const saves: string[] = [];
      stubPlantApi(saves);
      renderAt("/collection?view=plants");
      await openFormFromLayer(form);
      if (form.kind === "marker")
        await userEvent.type(screen.getByLabelText(MARKER_FIELD, { selector: "input" }), "rot");
      await userEvent.click(screen.getByRole("button", { name: form.save ?? "" }));
      await waitFor(() => expect(saves).toHaveLength(1), { timeout: 5_000 });
      await expectPlantLayer(form.tab);
    },
    15_000,
  );

  it("US-BES-07 · US-QS-32 · #1977 the archive of a plant is one tap in the menu Mehr: no form, back to the list, the undo in the plant's place", async () => {
    const saves: string[] = [];
    stubPlantApi(saves);
    renderAt("/collection?view=plants");
    await openPlant("Bogenhanf");
    const layer = await plantPage("Bogenhanf");
    await userEvent.click(within(layer).getByRole("button", { name: "Mehr" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Pflanze archivieren" }));
    await waitFor(() => expect(saves).toEqual(["/specimens/e1/archive"]), { timeout: 5_000 });
    await waitFor(() => expect(route.pathname).toBe("/collection"), { timeout: 5_000 });
    expect(route.search).not.toContain("form=");
    expect(screen.queryByRole("heading", { level: 1, name: "Pflanze archivieren" })).toBeNull();
    // The row of the plant stays in its place as „Name“ archiviert · Rückgängig (SG-FEED-03), said once to the live region.
    expect(
      await screen.findByText("„Bogenhanf“ archiviert", undefined, { timeout: 5_000 }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rückgängig: Bogenhanf" })).toBeTruthy();
    expect(await screen.findByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
  }, 15_000);

  it("US-QS-32 · SG-NAV-09 · P-10 a plant address whose id does not decode keeps its address and says the plant is not there, not the list", async () => {
    stubPlantApi();
    renderAt("/collection/plant/%E0%A4%A");
    expect(
      await screen.findByText("Diese Pflanze gibt es nicht in deiner Sammlung", undefined, {
        timeout: 5_000,
      }),
    ).toBeTruthy();
    expect(route.pathname).toBe("/collection/plant/%E0%A4%A");
    expect(screen.queryByRole("heading", { level: 1, name: "Sammlung" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zur Sammlung" }));
    await waitFor(() => expect(route.pathname).toBe("/collection"));
  }, 15_000);

  it("US-BES-07 · US-QS-32 an old address ?form=archive-plant opens the list with no form and no notice", async () => {
    stubPlantApi();
    renderAt("/collection?view=plants&form=archive-plant&plant=e1");
    expect(await screen.findByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "Pflanze archivieren" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  }, 15_000);

  it("US-QS-32 a form opened by its address (a reload) has the plant layer below it, on its tab: Back returns to the plant", async () => {
    stubPlantApi();
    renderAt("/collection?view=plants&form=marker&plant=e1&tab=pflege");
    await screen.findByRole("heading", { name: "Kennzeichen" }, { timeout: 5_000 });
    expect(screen.getByRole("button", { name: "Abbrechen" })).toBeTruthy();
    back();
    await expectPlantLayer(CARE);
  }, 15_000);

  it("US-QS-32 a form opened by its address: the chevron returns to the plant layer too", async () => {
    stubPlantApi();
    renderAt("/collection?view=plants&form=repot&plant=e1");
    await screen.findByRole("heading", { name: "Pflanze umtopfen" }, { timeout: 5_000 });
    // The plan of the plant is read first: the frame of the loaded form replaces the loading one, so wait for its field.
    await screen.findByLabelText("Umgetopft am");
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    await expectPlantLayer(OVERVIEW);
  }, 15_000);

  it("US-QS-32 an address of a plant that is not there still closes with a notice to the list, never to a plant layer", async () => {
    stubPlantApi();
    renderAt("/collection?view=plants&form=marker&plant=zz");
    expect(
      await screen.findByText(
        "Diese Pflanze gibt es in deiner Sammlung nicht (mehr). Die Ansicht ist geschlossen.",
        undefined,
        { timeout: 5_000 },
      ),
    ).toBeTruthy();
    await waitFor(() => expect(route.search).not.toContain("form="));
    expect(route.search).not.toContain("sheet=");
  }, 15_000);
});

/** The archive list that answers after the read of the plant (not found, as it is archived): a reload must wait for it. */
const LATE_ARCHIVE_MS = 150;

/**
 * Opens the layer Archiv, from its row the page of the archived plant, and from the menu "Mehr" of that page the catch-date
 * form (US-BES-11, F-0128, owner answer Q-85): the row has no action of its own, so the form is a sheet above the page.
 */
async function openCatchDateFromArchive() {
  await screen.findByRole("link", { name: /^Bogenhanf(\s|$)/ }, { timeout: 5_000 });
  await openArchive();
  await userEvent.click(await screen.findByRole("link", { name: /^Alter Ficus(\s|$)/ }));
  await openCatchDateOnPage();
}

/** The form from the menu "Mehr" of the page of the archived plant. */
async function openCatchDateOnPage() {
  await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: "Fangdatum ändern" }));
  await screen.findByRole("heading", { name: "Fangdatum" }, { timeout: 5_000 });
  expect(route.search).toContain("form=catch-date");
}

/** The page of the archived plant is shown again, and no form is in the address. */
async function expectArchivedPage() {
  await waitFor(() => expect(route.pathname).toBe("/collection/plant/e9"), { timeout: 5_000 });
  expect(route.search).not.toContain("form=");
  expect(
    await screen.findByRole("heading", { level: 1, name: "Alter Ficus" }, { timeout: 5_000 }),
  ).toBeTruthy();
}

/** The archive page is shown again, and no form is in the address. */
async function expectArchivePage() {
  await waitFor(() => expect(route.pathname).toBe("/collection/archive"), { timeout: 5_000 });
  expect(route.search).not.toContain("form=");
  expect(await screen.findByRole("region", { name: "Archiv" }, { timeout: 5_000 })).toBeTruthy();
}

describe("US-QS-32 the catch-date form opened from the page of an archived plant names that page as its way back", () => {
  it("US-QS-32 the sheet has no back control, Abbrechen is the way out, and the plant's name stays the first line", async () => {
    stubPlantApi([], [ARCHIVED]);
    renderAt("/collection?view=plants");
    await openCatchDateFromArchive();
    expect(route.pathname).toBe("/collection/plant/e9");
    expect(screen.getByRole("button", { name: "Abbrechen" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Zurück zu/ })).toBeNull();
    expect(screen.getByText("Alter Ficus", { selector: "p" })).toBeTruthy();
  }, 15_000);

  it("US-QS-32 the system Back returns to the page, Back from there to the archive page, and Back from there to the list", async () => {
    stubPlantApi([], [ARCHIVED]);
    renderAt("/collection?view=plants");
    await openCatchDateFromArchive();
    back();
    await expectArchivedPage();
    back();
    await expectArchivePage();
    back();
    await waitFor(() => expect(route.pathname).toBe("/collection"));
    expect(route.search).not.toContain("sheet=");
    expect(route.search).not.toContain("form=");
  }, 15_000);

  it("US-QS-32 · F-0129 Abbrechen returns to the page of the archived plant without a write", async () => {
    const saves: string[] = [];
    stubPlantApi(saves, [ARCHIVED]);
    renderAt("/collection?view=plants");
    await openCatchDateFromArchive();
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    await expectArchivedPage();
    expect(saves).toHaveLength(0);
  }, 15_000);

  it("US-QS-32 · F-0129 Abbrechen, Back and a save return to the page, whose chevron leads to the archive, with the view and the grouping kept below it (SG-NAV-02, SG-NAV-05)", async () => {
    const saves: string[] = [];
    stubPlantApi(saves, [ARCHIVED]);
    renderAt("/collection?view=plants&group=location");
    await openCatchDateFromArchive();
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    await expectArchivedPage();
    // The other two ways back land on the same page.
    await openCatchDateOnPage();
    back();
    await expectArchivedPage();
    await openCatchDateOnPage();
    await userEvent.click(screen.getByRole("button", { name: "Fangdatum sichern" }));
    await waitFor(() => expect(saves).toEqual(["/specimens/e9/catch-date"]), { timeout: 5_000 });
    await expectArchivedPage();
    // The chevron of the page leads back to the archive, and the list below it is as the keeper chose it.
    await userEvent.click(await screen.findByRole("button", { name: "Zurück zum Archiv" }));
    await expectArchivePage();
    back();
    await waitFor(() => expect(route.pathname).toBe("/collection"));
    expect(route.search).toContain("view=plants");
    expect(route.search).toContain("group=location");
    expect(route.search).not.toContain("group=phase");
  }, 30_000);

  it("US-QS-32 · Q-32 a save returns to the page of the archived plant", async () => {
    const saves: string[] = [];
    stubPlantApi(saves, [ARCHIVED]);
    renderAt("/collection?view=plants");
    await openCatchDateFromArchive();
    await userEvent.click(screen.getByRole("button", { name: "Fangdatum sichern" }));
    await waitFor(() => expect(saves).toEqual(["/specimens/e9/catch-date"]), { timeout: 5_000 });
    await expectArchivedPage();
  }, 15_000);

  it("US-QS-32 a reload at the form's address opens the page of the archived plant under it, and Abbrechen returns there", async () => {
    stubPlantApi([], [ARCHIVED], LATE_ARCHIVE_MS);
    renderAt("/collection?view=plants");
    await openCatchDateFromArchive();
    const address = `${route.pathname}${route.search}`;
    cleanup();
    renderAt(address);
    await screen.findByRole("heading", { name: "Fangdatum" }, { timeout: 5_000 });
    await userEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    await expectArchivedPage();
    // Nothing of the app lies below a reloaded page: its chevron replaces it by the Archiv layer, never leaving the app.
    await userEvent.click(await screen.findByRole("button", { name: "Zurück zum Archiv" }));
    await expectArchivePage();
  }, 20_000);

  it("US-QS-32 the system Back from a form opened by its address (a reload) returns to the page of the archived plant", async () => {
    stubPlantApi([], [ARCHIVED], LATE_ARCHIVE_MS);
    renderAt("/collection?view=plants");
    await openCatchDateFromArchive();
    const address = `${route.pathname}${route.search}`;
    cleanup();
    renderAt(address);
    await screen.findByRole("heading", { name: "Fangdatum" }, { timeout: 5_000 });
    back();
    await expectArchivedPage();
  }, 20_000);

  it("US-QS-32 the question about unsaved input still guards it: Verwerfen returns to the page of the archived plant", async () => {
    stubPlantApi([], [ARCHIVED]);
    renderAt("/collection?view=plants");
    await openCatchDateFromArchive();
    fireEvent.change(screen.getByLabelText("Fangdatum", { selector: "input" }), {
      target: { value: "2025-12-24" },
    });
    await waitFor(() => expect(route.guarded).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    const dialog = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    await waitFor(() => expect(route.guarded).toBe(true));
    await userEvent.click(within(dialog).getByRole("button", { name: "Eingabe verwerfen" }));
    await expectArchivedPage();
    expect(route.guarded).toBe(false);
  }, 20_000);

  it("US-QS-32 an old address of the form with origin=archive still has the archive page below it, and Abbrechen returns there", async () => {
    stubPlantApi([], [ARCHIVED]);
    renderAt("/collection?view=plants&form=catch-date&plant=e9&origin=archive");
    await screen.findByRole("heading", { name: "Fangdatum" }, { timeout: 5_000 });
    await userEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    await expectArchivePage();
  }, 20_000);

  it("US-QS-32 a catch-date address of a plant that is neither active nor archived still closes with a notice to the list, once the archive has answered", async () => {
    stubPlantApi([], [ARCHIVED], LATE_ARCHIVE_MS);
    renderAt("/collection?view=plants&form=catch-date&plant=zz&origin=archive");
    expect(
      await screen.findByText(
        "Diese Pflanze gibt es in deiner Sammlung nicht (mehr). Die Ansicht ist geschlossen.",
        undefined,
        { timeout: 5_000 },
      ),
    ).toBeTruthy();
    await waitFor(() => expect(route.search).not.toContain("form="));
    expect(route.search).not.toContain("sheet=plant");
  }, 15_000);

  it("US-QS-32 the same form opened from the plant layer returns to the plant layer, also by its address", async () => {
    stubPlantApi([], [ARCHIVED]);
    renderAt("/collection?view=plants&form=catch-date&plant=e1&tab=pflege");
    await screen.findByRole("heading", { name: "Fangdatum" }, { timeout: 5_000 });
    await userEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    await expectPlantLayer(CARE);
  }, 15_000);
});

describe("US-QS-32 the unsaved-input question still guards a form that leads back to the plant", () => {
  /** Types into the marker form and waits for the guard entry to commit. */
  async function typeInMarker() {
    await openFormFromLayer(FORMS[1] as FormCase);
    await userEvent.type(screen.getByLabelText(MARKER_FIELD, { selector: "input" }), "rot");
    await waitFor(() => expect(route.guarded).toBe(true));
  }

  it("US-QS-32 Back with typed input asks; Verwerfen returns to the plant layer on its tab and leaves no guard entry ahead", async () => {
    stubPlantApi();
    renderAt("/collection?view=plants");
    await typeInMarker();
    leaveField();
    back();
    const dialog = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    await waitFor(() => expect(route.guarded).toBe(true));
    await userEvent.click(within(dialog).getByRole("button", { name: "Eingabe verwerfen" }));
    await expectPlantLayer(HISTORY);
    expect(route.guarded).toBe(false);
    // Forward reaches the form on its own entry; a second Forward finds no guard entry behind it.
    forward();
    await waitFor(() => expect(route.search).toContain("form=marker"));
    expect(route.guarded).toBe(false);
    forward();
    expect(route.guarded).toBe(false);
  }, 20_000);

  it("US-QS-32 the chevron with typed input asks, and Verwerfen returns to the plant layer on its tab", async () => {
    stubPlantApi();
    renderAt("/collection?view=plants");
    await typeInMarker();
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    const dialog = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    await waitFor(() => expect(route.guarded).toBe(true));
    await userEvent.click(within(dialog).getByRole("button", { name: "Eingabe verwerfen" }));
    await expectPlantLayer(HISTORY);
  }, 20_000);

  it("US-QS-32 Weiter bearbeiten keeps the form and its input above the plant layer", async () => {
    stubPlantApi();
    renderAt("/collection?view=plants");
    await typeInMarker();
    leaveField();
    back();
    const dialog = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Weiter bearbeiten" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Eingabe verwerfen?" })).toBeNull(),
    );
    expect(
      (screen.getByLabelText(MARKER_FIELD, { selector: "input" }) as HTMLInputElement).value,
    ).toBe("rot");
    expect(route.search).toContain("form=marker");
  }, 20_000);
});

/** The second plant of the list, opened after the reloaded one closes (US-QS-15). */
const SECOND = { ...card, id: "e2", name: "Basilikum", speciesName: "Ocimum basilicum" };

/** The API of two plants: each plant's reads answer the same empty views, and the list holds both cards (US-QS-15). */
function stubTwoPlants() {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/locations") return response(200, { locations: [] });
      if (path === "/light-zones") return response(200, { zones: [] });
      if (path === "/specimens/archived") return response(200, { archived: [] });
      if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
      if (/^\/specimens\/e[12]\/measurements$/.test(path)) return response(200, emptyView);
      if (/^\/specimens\/e[12]\/repot-plan$/.test(path)) return response(200, repotPlan);
      if (/^\/specimens\/e[12]\/watering$/.test(path))
        return response(200, { lastWateredOn: null });
      return (
        answerCardRead(new URL(String(url)), [card as SpecimenCard, SECOND as SpecimenCard]) ??
        response(404, {})
      );
    }),
  );
}

/** The entries of the app: the list, and the page of a plant it opened at `index` (the entry below the page is the list). */
function renderStack(entries: string[], index: number) {
  render(
    <MemoryRouter initialEntries={entries} initialIndex={index}>
      <Address />
      <CollectionArea api="http://api" token={async () => "tok"} onSpeciesChoose={() => {}} />
    </MemoryRouter>,
  );
}

describe("US-QS-15 issue 2147 · a plant layer reloaded on a tab and a later page closes to the list; the next plant opens on its first page", () => {
  it("US-QS-15 issue 2147 · a plant on Pflege with an old treatments page closes with Back to the list, and the next plant opens on Überblick with no part of the old address", async () => {
    stubTwoPlants();
    renderStack(["/collection?view=plants", "/collection/plant/e1?tab=pflege&ofrom=2"], 1);
    await expectPlantLayer(CARE);
    back();
    await waitFor(() => expect(route.pathname).toBe("/collection"), { timeout: 5_000 });
    expect(route.search).not.toContain("ofrom=");
    expect(route.search).not.toContain("tab=");
    await openPlant("Basilikum");
    await waitFor(() => expect(route.pathname).toBe("/collection/plant/e2"), { timeout: 5_000 });
    expect(route.search).toBe("");
    expect(
      await screen.findByRole("tab", { name: OVERVIEW.label, selected: true }, { timeout: 5_000 }),
    ).toBeTruthy();
  }, 20_000);
});
