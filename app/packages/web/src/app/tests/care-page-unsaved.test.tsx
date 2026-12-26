// @vitest-environment jsdom
// SG-FORM-06, US-BES-09: both pages "Mein Pflegeprofil", of a species and of a plant, ask before changed input is left,
// with the real router, the real care form and the real tab link.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { flushSync } from "react-dom";
import { Link, Route, Routes, useLocation, useParams, useSearchParams } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CareProfileEntry, Layered, Species, SpecimenCard } from "@pflanzendex/core";
import { SpeciesPage } from "@/catalog/species-page/species-page";
import { CareProfileSection } from "@/collection/care-profile-page/care-profile-page";
import { CareProfilePage } from "@/collection/plants-screen/plant-layers/plant-layer/plant-care-tab/plant-care-tab";
import { useSubpageBack } from "@/collection/plants-screen/plant-page/use-subpage-back";
import { AccountIdProvider } from "@/shared/data/client/account-id/account-id";
import { careProfileLink } from "@/shared/patterns/navigation/care-profile-link/care-profile-link";
import { ReselectLink } from "@/shared/patterns/navigation/navigation/reselect-link/reselect-link";
import { historyIndex } from "@/shared/patterns/responsive/unsaved-input-dialog/page-guard/use-leave-listeners";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { ShortcutProvider } from "@/shared/platform/device/keyboard/shortcut-provider/shortcut-provider";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { ScrollMemory } from "@/shared/platform/routing/scroll-memory/scroll-memory";
import { setViewportWidth } from "@/shared/testing/viewport-mock";

const API = "http://api";
const token = async () => "tok";

const species = {
  id: "s1",
  latinName: "Dracaena trifasciata",
  germanName: "Bogenhanf",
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
} as unknown as Species;

const none = <T,>(): Layered<T> => ({
  catalog: null,
  own: null,
  effective: null,
  source: "unknown",
});

const entry = (hints: string | null): CareProfileEntry => ({
  speciesId: "s1",
  speciesName: "Bogenhanf",
  speciesLatinName: "Dracaena trifasciata",
  speciesGermanName: "Bogenhanf",
  activeSpecimens: 1,
  wateringHint: null,
  deviates: hints !== null,
  lightNeedUnknown: false,
  mergedInto: null,
  notice: null,
  profile: {
    growthLocation: none(),
    dormancyLocation: none(),
    lightZone: { catalog: "z1", own: null, effective: "z1", source: "catalog" },
    dormancy: none(),
    wateringGrowthDays: none(),
    wateringDormancyDays: none(),
    ownHints: {
      catalog: null,
      own: hints,
      effective: hints,
      source: hints ? "profile" : "unknown",
    },
  },
});

/**
 * Fake server: the species, the own care profile and its lists; a save keeps the hints. `refuse` answers the save with a
 * refusal; `slow` never answers the reread after a save; `hints` is the own hint it starts with.
 */
function fakeServer(how: { refuse?: boolean; slow?: boolean; hints?: string } = {}) {
  let hints: string | null = how.hints ?? null;
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "PUT") {
        if (how.refuse)
          return answer({ error: { code: "system.unexpected", text: "Nicht gesichert." } }, 422);
        hints = (JSON.parse(String(init.body)) as { ownHints: string }).ownHints;
        return answer({ speciesId: "s1" });
      }
      if (path === "/care-profiles" && how.slow && hints !== null)
        return new Promise<Response>(() => undefined);
      if (path === "/care-profiles") return answer({ entries: [entry(hints)] });
      if (path === "/locations") return answer({ locations: [] });
      if (path === "/light-zones")
        return answer({
          zones: [{ id: "z1", name: "Zone 1", luxCeiling: 5000, sortOrder: 0, daylight: false }],
        });
      if (path === "/species/s1") return answer(species);
      return answer({}, 404);
    }),
  );
}

const card = { id: "p1", name: "Stubentiger", speciesId: "s1" } as SpecimenCard;

function SpeciesRoute() {
  const { pageId } = useParams();
  return (
    <SpeciesPage
      api={API}
      token={token}
      onChoose={() => undefined}
      openId={pageId ?? null}
      tab="collection"
      profileSection={(id, onCancel) => (
        <CareProfileSection api={API} token={token} speciesId={id} onCancel={onCancel} />
      )}
    />
  );
}

/** The plant and its page "Pflegeprofil", as the plant page wires them. */
function PlantRoute() {
  const [params] = useSearchParams();
  const { pathname, search } = useLocation();
  const back = useSubpageBack(card);
  if (params.get("page") !== "care-profile")
    return <Link {...careProfileLink(pathname, search)}>Mein Pflegeprofil</Link>;
  return <CareProfilePage card={card} access={{ api: API, token }} back={back} />;
}

/** A link of the page that keeps it shown: only the search changes, as for a sheet above it. */
function StayingLink() {
  const { pathname, search } = useLocation();
  return <Link to={{ pathname, search: `${search}&sheet=about` }}>Blatt über der Seite</Link>;
}

const HOME = { href: "/today", label: "Heute", icon: null };
const TARGETS = {
  search: "/collection/species",
  today: "/today",
  collection: "/collection",
  species: "/collection/species",
  wishlist: "/wishlist",
};

const app = () =>
  render(
    <TransitionRouter>
      <ShortcutProvider mode="plain" targets={TARGETS}>
        <AnnouncerProvider>
          <AccountIdProvider account="a">
            <ScrollMemory />
            <ReselectLink item={HOME} className={() => ""}>
              Heute
            </ReselectLink>
            <StayingLink />
            <Routes>
              <Route path="/today" element={<p>Heutige Aufgaben</p>} />
              <Route path="/collection/species/:pageId" element={<SpeciesRoute />} />
              <Route path="/collection/plant/:id" element={<PlantRoute />} />
            </Routes>
          </AccountIdProvider>
        </AnnouncerProvider>
      </ShortcutProvider>
    </TransitionRouter>,
  );

const PAGES = [
  {
    of: "a species",
    below: "/collection/species/s1?tab=care",
    at: "/collection/species/s1?tab=care&page=care-profile",
    opener: "Pflegeprofil bearbeiten",
    chevron: "Zurück zu Bogenhanf",
  },
  {
    of: "a plant",
    below: "/collection/plant/p1?tab=pflege",
    at: "/collection/plant/p1?tab=pflege&page=care-profile",
    opener: "Mein Pflegeprofil",
    chevron: "Zurück zu Stubentiger",
  },
] as const;
type Page = (typeof PAGES)[number];

const where = () => window.location.pathname + window.location.search;
const arrived = (address: string) => waitFor(() => expect(where()).toBe(address));
const hints = () => screen.findByLabelText<HTMLTextAreaElement>("Eigene Hinweise für „Bogenhanf“");
const question = () => screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
const noQuestion = () => expect(screen.queryByRole("dialog")).toBeNull();
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const systemBack = () => act(async () => window.history.back());
/** A keyboard shortcut of the desktop, with the focus outside a field (US-QS-11). */
const shortcut = async (key: string) => {
  (document.activeElement as HTMLElement).blur();
  await userEvent.keyboard(key);
};

/** The ways out of the page, and where each one leads. */
const WAYS = [
  { way: "the chevron", leave: (p: Page) => press(p.chevron), to: (p: Page) => p.below },
  { way: '"Abbrechen"', leave: () => press("Abbrechen"), to: (p: Page) => p.below },
  { way: "system Back", leave: () => systemBack(), to: (p: Page) => p.below },
  {
    way: "a tab",
    leave: () => userEvent.click(screen.getByRole("link", { name: "Heute" })),
    to: () => "/today",
  },
  { way: 'the shortcut "h"', leave: () => shortcut("h"), to: () => "/today" },
] as const;

/** Opens the page as the keeper does: from the page below it, by its button. */
async function open(page: Page) {
  window.history.replaceState(null, "", page.below);
  app();
  await userEvent.click(await screen.findByRole("link", { name: page.opener }));
  await hints();
}
const type = async () => userEvent.type(await hints(), "Nicht zu nass");

beforeEach(() => {
  setViewportWidth(360);
  fakeServer();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * What Chromium does with `popstate` and jsdom does not show: the listeners of `window` run in the order they were added,
 * capture or not, and React swaps the screen as soon as the router, the first of them, has heard the step. A listener of the
 * page is gone before its turn (issue 3276), so here only the router's is added.
 */
function listenAsChromiumDoes() {
  const add = window.addEventListener.bind(window);
  let routerListens = false;
  vi.spyOn(window, "addEventListener").mockImplementation((type, listener, options) => {
    if (type !== "popstate") return add(type, listener, options);
    if (!routerListens) add(type, listener, options);
    routerListens = true;
  });
}

describe.each(PAGES)(
  "US-QS-32 · SG-FORM-06 system Back of the care page of $of in Chromium",
  (page) => {
    beforeEach(listenAsChromiumDoes);
    afterEach(() => void vi.restoreAllMocks());

    it("US-QS-32 · SG-FORM-06 asks with changed input though the router heard the step first", async () => {
      await open(page);
      await type();
      await systemBack();
      await question();
      await arrived(page.at);
      await press("Weiter bearbeiten");
      expect((await hints()).value).toBe("Nicht zu nass");
      await systemBack();
      await question();
      await press("Eingabe verwerfen");
      await arrived(page.below);
      noQuestion();
    });
  },
);

/**
 * A system Back that comes before React has drawn what the typing set off: the page below is stacked already, the guard has
 * not rendered since. `act` keeps the router's transition back, `flushSync` lets only the typing itself through.
 */
const typeAndBackAtOnce = (field: HTMLTextAreaElement) =>
  act(async () => {
    const popped = new Promise((done) => window.addEventListener("popstate", done, { once: true }));
    fireEvent.input(field, { target: { value: "Nicht zu nass" } });
    flushSync(() => undefined);
    window.history.back();
    await popped;
  });

describe.each(PAGES)("US-QS-32 · SG-FORM-06 the care page of $of opened by its address", (page) => {
  it("US-QS-32 · SG-FORM-06 asks when system Back comes right after the first input", async () => {
    window.history.replaceState(null, "", page.at);
    app();
    await typeAndBackAtOnce(await hints());
    await question();
    await arrived(page.at);
    await press("Eingabe verwerfen");
    await arrived(page.below);
  });
});

describe.each(PAGES)("US-BES-09 · SG-FORM-06 the care profile page of $of", (page) => {
  describe.each(WAYS)("left by $way", ({ leave, to }) => {
    it("US-BES-09 · SG-FORM-06 asks with changed input, keeps it, and leaves after a discard", async () => {
      await open(page);
      await type();
      await leave(page);
      await question();
      expect(where()).toBe(page.at);
      await press("Weiter bearbeiten");
      noQuestion();
      expect((await hints()).value).toBe("Nicht zu nass");
      await leave(page);
      await question();
      await press("Eingabe verwerfen");
      await arrived(to(page));
      noQuestion();
    });

    it("US-BES-09 · SG-FORM-06 leaves at once with nothing changed", async () => {
      await open(page);
      await leave(page);
      await arrived(to(page));
      noQuestion();
    });
  });

  it("US-BES-09 · SG-FORM-06 a second system Back keeps the question and the input", async () => {
    await open(page);
    await type();
    await systemBack();
    await question();
    await systemBack();
    await question();
    await arrived(page.at);
    await press("Weiter bearbeiten");
    expect((await hints()).value).toBe("Nicht zu nass");
  });

  it("US-BES-09 · SG-FORM-06 a letter typed in the field and the overview of the keys leave nothing, so nothing is asked", async () => {
    await open(page);
    await type();
    await userEvent.keyboard("h");
    await shortcut("?");
    noQuestion();
    expect(where()).toBe(page.at);
  });

  it('US-BES-09 · SG-FORM-06 the search key "/" leaves a page without a search field, so it asks', async () => {
    await open(page);
    await type();
    await shortcut("/");
    expect(await question()).toBeTruthy();
    expect(where()).toBe(page.at);
  });

  it("US-BES-09 · SG-FORM-06 a link that keeps the page shown asks nothing, and the input stays guarded", async () => {
    await open(page);
    await type();
    await userEvent.click(screen.getByRole("link", { name: "Blatt über der Seite" }));
    await arrived(`${page.at}&sheet=about`);
    noQuestion();
    expect((await hints()).value).toBe("Nicht zu nass");
    await userEvent.click(screen.getByRole("link", { name: "Heute" }));
    await question();
  });

  it("US-QS-32 · SG-FORM-06 a Back that closes a sheet and one right after it ask on the page", async () => {
    await open(page);
    await type();
    await userEvent.click(screen.getByRole("link", { name: "Blatt über der Seite" }));
    await arrived(`${page.at}&sheet=about`);
    // Two Backs before React draws: `act` holds the render back.
    await act(async () => {
      for (let back = 0; back < 2; back += 1) {
        const popped = new Promise((done) =>
          window.addEventListener("popstate", done, { once: true }),
        );
        window.history.back();
        await popped;
      }
    });
    await question();
    await arrived(page.at);
    await press("Eingabe verwerfen");
    await arrived(page.below);
  });

  it("US-BES-09 · SG-FORM-06 'Auf Katalog zurücksetzen' leaves a clean form without unsaved input: a direct link gets no entry", async () => {
    fakeServer({ hints: "Alt" });
    window.history.replaceState(null, "", page.at);
    app();
    await waitFor(async () => expect((await hints()).value).toBe("Alt"));
    await press("Auf Katalog zurücksetzen: Eigene Hinweise (Bogenhanf)");
    await waitFor(async () => expect((await hints()).value).toBe(""));
    expect(historyIndex(window.history.state)).toBe(0);
    noQuestion();
  });

  it("US-BES-09 · SG-FORM-06 input taken back leaves at once", async () => {
    await open(page);
    await type();
    await userEvent.clear(await hints());
    await systemBack();
    await arrived(page.below);
    noQuestion();
  });

  it("US-BES-09 · SG-FORM-06 a save asks nothing, and nothing is asked after it", async () => {
    await open(page);
    await type();
    await press("Sichern: Bogenhanf");
    await screen.findByText(/Pflegeprofil für/);
    noQuestion();
    await systemBack();
    await arrived(page.below);
    noQuestion();
  });

  it("US-BES-09 · SG-FORM-06 a saved input asks nothing before the page has reread it", async () => {
    fakeServer({ slow: true });
    await open(page);
    await type();
    await press("Sichern: Bogenhanf");
    await screen.findByText(/Pflegeprofil für/);
    await systemBack();
    await arrived(page.below);
    noQuestion();
  });

  it("US-BES-09 · SG-FORM-06 a refused save keeps the input unsaved, so leaving asks", async () => {
    fakeServer({ refuse: true });
    await open(page);
    await type();
    await press("Sichern: Bogenhanf");
    await screen.findByRole("alert");
    await systemBack();
    await question();
    expect((await hints()).value).toBe("Nicht zu nass");
  });

  it("US-BES-09 · SG-FORM-06 input changed again after a save asks again", async () => {
    fakeServer({ slow: true });
    await open(page);
    await type();
    await press("Sichern: Bogenhanf");
    await screen.findByText(/Pflegeprofil für/);
    await userEvent.type(await hints(), " giessen");
    await systemBack();
    await question();
  });

  it("US-BES-09 · SG-FORM-06 the same text typed again after 'Auf Katalog zurücksetzen' is unsaved", async () => {
    await open(page);
    await type();
    await press("Sichern: Bogenhanf");
    await press("Auf Katalog zurücksetzen: Eigene Hinweise (Bogenhanf)");
    await screen.findByText(/gilt wieder nach Katalog/);
    await waitFor(async () => expect((await hints()).value).toBe(""));
    await type();
    await systemBack();
    await question();
  });

  it("US-BES-09 · SG-FORM-06 system Back asks after a direct link too, and then leads to the page below", async () => {
    window.history.replaceState(null, "", page.at);
    app();
    await type();
    await systemBack();
    await question();
    await arrived(page.at);
    expect((await hints()).value).toBe("Nicht zu nass");
    await press("Eingabe verwerfen");
    await arrived(page.below);
  });
});
