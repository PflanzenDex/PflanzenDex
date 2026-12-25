// @vitest-environment jsdom
// SG-FORM-06, US-BES-09, US-QS-32: from 1024 px the page "Mein Pflegeprofil" of a species stands in the pane beside the
// list of its tab. A control of the list that would replace the page asks before changed input is left, like every other
// way out, with the real router, the real routes, areas and care form.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handOverRoutes } from "@/app/destinations/collection-area/hand-over-routes/hand-over-routes";
import { EMPTY_DISTRIBUTION } from "@/collection/insights/distribution-test-helpers";
import { answerCardRead } from "@/collection/specimens/tests/cards-fake";
import { AccountIdProvider } from "@/shared/data/client/account-id/account-id";
import { DISCOVER_VIEW_KEY } from "@/shared/patterns/navigation/nav-item";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { ShortcutProvider } from "@/shared/platform/device/keyboard/shortcut-provider/shortcut-provider";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { setViewportWidth } from "@/shared/testing/viewport-mock";

const API = "http://api";
const token = async () => "tok";
const TARGETS = {
  search: "/collection/species",
  today: "/today",
  collection: "/collection",
  species: "/collection/species",
  wishlist: "/wishlist",
};

const species = (id: string, germanName: string, latinName: string) => ({
  id,
  latinName,
  germanName,
  synonyms: [],
  difficulty: 1,
  standardLevel: 2,
  lightDemandLux: 15_000,
  dormancyFrom: null,
  dormancyUntil: null,
  growthMeasure: "height",
  reviewStatus: "reviewed",
  own: false,
  version: 1,
});
const SPECIES = [
  species("s1", "Bogenhanf", "Dracaena trifasciata"),
  species("s2", "Efeutute", "Epipremnum aureum"),
];

const unset = { catalog: null, own: null, effective: null, source: "unknown" };
const PROFILE = {
  speciesId: "s1",
  speciesName: "Bogenhanf",
  speciesLatinName: "Dracaena trifasciata",
  speciesGermanName: "Bogenhanf",
  activeSpecimens: 1,
  wateringHint: null,
  deviates: false,
  lightNeedUnknown: false,
  mergedInto: null,
  notice: null,
  profile: {
    growthLocation: unset,
    dormancyLocation: unset,
    lightZone: unset,
    dormancy: unset,
    wateringGrowthDays: unset,
    wateringDormancyDays: unset,
    ownHints: unset,
  },
};

function answerFor(path: string): unknown {
  const one = SPECIES.find((s) => path === `/species/${s.id}`);
  if (one) return one;
  if (path === "/species")
    return { species: SPECIES.map((s) => ({ ...s, hit: null })), more: false, next: null };
  if (path === "/care-profiles") return { entries: [PROFILE] };
  if (path === "/locations") return { locations: [] };
  if (path === "/light-zones") return { zones: [] };
  if (path === "/discover/suggestions")
    return { deck: 1, suggestions: [], zoneFilter: null, empty: null };
  if (path === "/specimens/archived") return { archived: [] };
  if (path === "/specimens/distribution") return EMPTY_DISTRIBUTION;
  if (path === "/pokedex/ownership") return { ownership: { caught: [], unidentified: [] } };
  if (path === "/pokedex/seen") return { seen: [] };
  if (path === "/pokedex/tree") return { tree: null };
  if (path === "/wishes/candidates") return { candidates: [] };
  return {};
}

beforeEach(() => {
  window.localStorage.clear();
  setViewportWidth(1280);
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const u = new URL(String(url));
      return answerCardRead(u, []) ?? new Response(JSON.stringify(answerFor(u.pathname)));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const hand = {
  newSpecies: null,
  setNewSpecies: () => undefined,
  choose: () => undefined,
  toTheCatalog: () => undefined,
  toAddPlant: () => undefined,
  onCreated: () => undefined,
  startFromWish: () => undefined,
};

const where = () => window.location.pathname + window.location.search;
const arrived = (address: string) => waitFor(() => expect(where()).toBe(address));
const hints = () => screen.findByLabelText<HTMLTextAreaElement>("Eigene Hinweise für „Bogenhanf“");
const question = () => screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
const noQuestion = () => expect(screen.queryByRole("dialog")).toBeNull();
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const pressed = (name: string) =>
  screen.getByRole("button", { name }).getAttribute("aria-pressed") === "true";
const pane = () => document.querySelector("[data-page-pane]");

const ENTDECKEN = {
  species: "/discover/species/s1?view=catalog&tab=care",
  care: "/discover/species/s1?view=catalog&tab=care&page=care-profile",
};
const SAMMLUNG = {
  species: "/collection/species/s1?view=species&tab=care",
  care: "/collection/species/s1?view=species&tab=care&page=care-profile",
};

/** The care page beside the list of its tab, opened from the species page like the keeper does, and changed. */
async function changed(tab: typeof ENTDECKEN) {
  window.history.replaceState(null, "", tab.species);
  render(
    <TransitionRouter>
      <ShortcutProvider mode="plain" targets={TARGETS}>
        <AnnouncerProvider>
          <AccountIdProvider account="a">
            <Routes>{handOverRoutes(API, token, hand)}</Routes>
          </AccountIdProvider>
        </AnnouncerProvider>
      </ShortcutProvider>
    </TransitionRouter>,
  );
  await userEvent.click(await screen.findByRole("link", { name: "Pflegeprofil bearbeiten" }));
  await userEvent.type(await hints(), "Nicht zu nass");
  await arrived(tab.care);
}

/** The keeper stays: the address, the page and the input are as before. */
async function stayed(address: string) {
  await press("Weiter bearbeiten");
  noQuestion();
  expect(where()).toBe(address);
  expect((await hints()).value).toBe("Nicht zu nass");
}

// Each case renders the area with its lazy parts, so it needs more than the default time of a test.
describe(
  "US-BES-09 SG-FORM-06 a control beside the care page asks before it replaces the page",
  { timeout: 20_000 },
  () => {
    it('US-BES-09 the mode switch of "Entdecken" asks, and nothing of the switch happens while the keeper stays', async () => {
      await changed(ENTDECKEN);
      await press("Vorschläge");
      expect(await question()).toBeTruthy();
      await stayed(ENTDECKEN.care);
      expect(pressed("Katalog")).toBe(true);
      expect(window.localStorage.getItem(DISCOVER_VIEW_KEY)).not.toBe("suggestions");

      await press("Vorschläge");
      await question();
      await press("Eingabe verwerfen");
      await arrived("/discover/species/s1?view=suggestions");
      // The address changes first; the mode shows once its lazy part is there.
      await waitFor(() => expect(pressed("Vorschläge")).toBe(true));
      expect(window.localStorage.getItem(DISCOVER_VIEW_KEY)).toBe("suggestions");
    });

    it('US-BES-09 the mode switch of "Sammlung" asks too', async () => {
      await changed(SAMMLUNG);
      await press("Pflanzen");
      expect(await question()).toBeTruthy();
      await stayed(SAMMLUNG.care);

      await press("Pflanzen");
      await question();
      await press("Eingabe verwerfen");
      await arrived("/collection/species/s1?view=plants");
    });

    it("US-BES-09 a row of the list asks, and opens the page of that species, not its care page", async () => {
      await changed(ENTDECKEN);
      await press(/Efeutute/);
      expect(await question()).toBeTruthy();
      await stayed(ENTDECKEN.care);

      await press(/Efeutute/);
      await question();
      await press("Eingabe verwerfen");
      await arrived("/discover/species/s2?view=catalog");
      await waitFor(() => expect(pane()?.textContent).toContain("Efeutute"));
      expect(screen.queryByRole("textbox", { name: /Eigene Hinweise/ })).toBeNull();
    });

    it('US-BES-09 an entry of the menu "Ansicht" that opens a list asks too', async () => {
      const plants = {
        species: SAMMLUNG.species.replace("view=species", "view=plants"),
        care: SAMMLUNG.care.replace("view=species", "view=plants"),
      };
      await changed(plants);
      const archive = async () => {
        await userEvent.click(await screen.findByRole("button", { name: "Ansicht" }));
        await userEvent.click(await screen.findByRole("menuitem", { name: "Archiv" }));
      };
      await archive();
      expect(await question()).toBeTruthy();
      await stayed(plants.care);

      await archive();
      await question();
      await press("Eingabe verwerfen");
      await waitFor(() => expect(window.location.pathname).toBe("/collection/archive"));
    });

    it("US-BES-09 a control of the list that keeps the page shown asks nothing: the search", async () => {
      await changed(ENTDECKEN);
      await userEvent.type(screen.getByRole("searchbox"), "efe");
      await arrived(`${ENTDECKEN.care}&q=efe`);
      noQuestion();
      expect((await hints()).value).toBe("Nicht zu nass");
    });
  },
);
