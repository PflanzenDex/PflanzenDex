// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { LightLocation, SpecimenCard } from "@pflanzendex/core";
import { EMPTY_DISTRIBUTION } from "../../../collection/insights/distribution-test-helpers";
import { answerCardRead } from "../../../collection/specimens/tests/cards-fake";
import {
  openPlant,
  openTab,
  plantPage,
} from "../../../collection/specimens/tests/plants-test-helpers";
import { pushedFrom } from "../../../shared/patterns/navigation/pushed-page/pushed-page.state";
import { setViewportWidth } from "../../../shared/testing/viewport-mock";
import { CollectionArea } from "./collection-area";

// US-PHA-03, P-09, issue 3477: on the page of a plant of a keeper without locations, "Standorte verwalten" opens the
// management of locations and light zones as a page of the Sammlung, and both ways back, the system Back and the chevron,
// lead to the plant on its tab Standort.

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

/** The API of one plant and of a keeper whose locations are `places`; "POST /locations" adds one. */
function stubApi(places: LightLocation[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/locations") {
        if (init?.method !== "POST") return response(200, { locations: [...places] });
        const { name } = JSON.parse(String(init.body)) as { name: string };
        places.push({ id: "l1", name, lightZoneId: null, kind: "indoor" });
        return response(201, places.at(-1));
      }
      if (path === "/light-zones") return response(200, { zones: [] });
      if (path === "/specimens/archived") return response(200, { archived: [] });
      if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
      if (path === "/specimens/e1/measurements") return response(200, emptyView);
      if (path === "/specimens/e1/repot-plan") return response(200, repotPlan);
      if (path === "/specimens/e1/watering") return response(200, { lastWateredOn: null });
      return answerCardRead(new URL(String(url)), [card as SpecimenCard]) ?? response(404, {});
    }),
  );
}

const route: { navigate: NavigateFunction | null; pathname: string; search: string } = {
  navigate: null,
  pathname: "",
  search: "",
};
function Address() {
  const location = useLocation();
  route.navigate = useNavigate();
  route.pathname = location.pathname;
  route.search = location.search;
  return null;
}
// An async act: the queries of the page that appears answer on a timer, which must fall inside the act scope.
const back = () => act(async () => void route.navigate?.(-1));

type Entry = string | { pathname: string; search: string; state: unknown };

function renderAt(...entries: Entry[]) {
  render(
    <MemoryRouter initialEntries={entries}>
      <Address />
      <CollectionArea api="http://api" token={async () => "tok"} onSpeciesChoose={() => {}} />
    </MemoryRouter>,
  );
}

const PLANT = "/collection/plant/e1";
const MANAGE = "?view=plants&manage=locations";
/** From the page of a plant the management opens at its section "Standorte" (issue 3514). */
const MANAGE_AT_LOCATIONS = `${MANAGE}&list=locations`;
const LIST = "?view=plants";

const managementTitle = () =>
  screen.findByRole("heading", { level: 1, name: "Standorte und Lichtzonen" });
const chevron = (name: string) => screen.findByRole("button", { name });
const manageButton = () => screen.findByRole("button", { name: "Standorte verwalten" });
const locationsHeading = () => screen.findByRole("heading", { level: 2, name: /^Standorte/ });
const scrolled = vi.fn();

/** The plant's tab Standort, opened from the list as a keeper does. */
async function openLocationTab() {
  renderAt(`/collection${LIST}`);
  await openPlant("Bogenhanf");
  await openTab("Standort");
}

/** The page of the plant, on its tab Standort. */
async function expectPlantOnLocationTab() {
  await plantPage("Bogenhanf");
  const tab = await screen.findByRole("tab", { name: "Standort" });
  expect(tab.getAttribute("aria-selected")).toBe("true");
  expect(route.pathname).toBe(PLANT);
}

beforeAll(async () => {
  await Promise.all([
    import("../../../collection/collection-page/collection-page"),
    import("../../../light/light-page/light-page"),
    import("@/shared/ui/sheet.panel"),
    import("@/shared/platform/routing/route-focus/focus-moves"),
  ]);
}, 30_000);

beforeEach(() => {
  setViewportWidth(390);
  // jsdom does not scroll: the stub records which element was scrolled into view.
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled(this);
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  scrolled.mockClear();
  delete (Element.prototype as Partial<Element>).scrollIntoView;
});

describe("US-PHA-03 · P-09 the management of locations from the page of a plant (issue 3477)", () => {
  it("US-PHA-03 'Standorte verwalten' opens the management, and the system Back returns to the plant on the tab Standort", async () => {
    stubApi([]);
    await openLocationTab();
    await userEvent.click(await manageButton());

    await managementTitle();
    expect(route.pathname).toBe("/collection");
    expect(route.search).toBe(MANAGE_AT_LOCATIONS);

    await back();
    await expectPlantOnLocationTab();
    expect(await manageButton()).toBeTruthy();
  });

  it("US-PHA-03 'Standorte verwalten' opens the management at the section Standorte: it is scrolled into view and its heading has the focus (issue 3514)", async () => {
    stubApi([]);
    await openLocationTab();
    scrolled.mockClear();
    await userEvent.click(await manageButton());

    const heading = await locationsHeading();
    await waitFor(() => expect(scrolled).toHaveBeenCalledWith(heading.closest("section")));
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("US-PHA-03 · SG-HEAD-04 the chevron is 'Zurück zur Pflanze' and it is one step back", async () => {
    stubApi([]);
    await openLocationTab();
    await userEvent.click(await manageButton());
    await managementTitle();

    await userEvent.click(await chevron("Zurück zur Pflanze"));
    await expectPlantOnLocationTab();

    // One step back, not a new entry: the next Back leaves the plant for the list, not for the management.
    await back();
    await waitFor(() => expect(route.search).toBe(LIST));
    expect(route.pathname).toBe("/collection");
    expect(
      screen.queryByRole("heading", { level: 1, name: "Standorte und Lichtzonen" }),
    ).toBeNull();
  });

  it("US-PHA-03 the first location created there can be chosen on the page of the plant after the way back", async () => {
    stubApi([]);
    await openLocationTab();
    await userEvent.click(await manageButton());
    await managementTitle();
    await userEvent.click(await screen.findByRole("button", { name: "Standort anlegen" }));
    const layer = await screen.findByRole("dialog");
    await userEvent.type(within(layer).getByLabelText("Name"), "Fensterbank");
    await userEvent.click(within(layer).getByRole("button", { name: "Standort anlegen" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await userEvent.click(await chevron("Zurück zur Pflanze"));
    await expectPlantOnLocationTab();
    const select = await screen.findByRole("combobox", { name: "Standort für „Bogenhanf“" });
    expect(within(select).getByRole("option", { name: "Fensterbank" })).toBeTruthy();
  });

  it("US-PHA-03 · SG-NAV-05 after a reload the chevron still leads back to the plant on its tab", async () => {
    stubApi([]);
    renderAt(`${PLANT}?tab=standort`, {
      pathname: "/collection",
      search: MANAGE,
      state: pushedFrom(PLANT),
    });
    await managementTitle();
    await userEvent.click(await chevron("Zurück zur Pflanze"));
    await expectPlantOnLocationTab();
  });

  it("US-PHA-03 a link to the management itself starts at the top and keeps 'Zurück zur Sammlung'", async () => {
    stubApi([]);
    renderAt(`/collection${MANAGE}`);
    await managementTitle();
    await locationsHeading();
    await new Promise((done) => requestAnimationFrame(() => done(undefined)));
    expect(scrolled).not.toHaveBeenCalled();
    await userEvent.click(await chevron("Zurück zur Sammlung"));
    await waitFor(() => expect(route.search).toBe(LIST));
    expect(route.pathname).toBe("/collection");
  });

  it("US-QS-19 closing the management drops 'list=locations', so the next way in starts at the top (issue 2212)", async () => {
    stubApi([]);
    renderAt(`/collection${MANAGE_AT_LOCATIONS}`);
    await managementTitle();
    await userEvent.click(await chevron("Zurück zur Sammlung"));
    await waitFor(() => expect(route.search).toBe(LIST));
    expect(route.pathname).toBe("/collection");
  });
});
