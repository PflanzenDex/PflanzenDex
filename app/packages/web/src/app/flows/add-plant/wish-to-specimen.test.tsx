// @vitest-environment jsdom
import {
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The sign-in service is a foreign system: UserManager is replaced, app and modules run for real.
const mgr = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("oidc-client-ts", () => ({
  WebStorageStateStore: vi.fn(),
  UserManager: class {
    settings = { authority: "http://auth/realm" };
    events = {
      addUserSignedOut: () => undefined,
      removeUserSignedOut: () => undefined,
      addSilentRenewError: () => undefined,
      removeSilentRenewError: () => undefined,
    };
    getUser = mgr.getUser;
    removeUser = vi.fn(async () => undefined);
    signinRedirect = vi.fn(async () => undefined);
    // The sign-in manager of the app wraps this method for the shared renewal (issue 2274, api/renewal.ts).
    signinSilent = vi.fn(async () => undefined);
    signoutRedirect = vi.fn(async () => undefined);
  },
}));

import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { byTextContent } from "@/shared/testing/by-text-content";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";
import { App } from "../../frame/app/app";
import { EMPTY_DISTRIBUTION } from "../../../collection/insights/distribution-test-helpers";
import { NO_CARDS_PAGE, NO_CARDS_SUMMARY } from "../../../collection/specimens/tests/cards-fake";

// US-WUN-05: after "Gekauft" the app opens the creation of a specimen with the species preselected from the catalog, or
// the catalog search with the wish name; the wish is linked to the specimen it became ("bought → specimen").
// The way loads its parts on demand (DS-08); on a busy machine (coverage run) a chunk can take longer than one second.
configure({ asyncUtilTimeout: 5000 });

// The parts of the way are lazy chunks (DS-08): the signed-in shell and its routes, the areas it opens, the wishlist with
// its bought sheet (a phone sheet, so its own chunk too), the add-plant flow and the catalog. They load first (#444, the
// pattern of collection-area.test.tsx), so the waits in `open` depend on the data only (issue 2136).
beforeAll(async () => {
  await Promise.all([
    import("@/app/frame/app/signed-in-frame/signed-in-frame"),
    import("@/app/frame/app/signed-in-frame/app-badge/app-badge"),
    import("@/app/routes"),
    import("@/app/destinations/today-area/today-area"),
    import("@/app/destinations/collection-area/collection-area"),
    import("@/app/destinations/discover-area/discover-area"),
    import("@/collection/collection-page/collection-page"),
    import("@/catalog/species-page/species-page"),
    import("@/wishlist/wishlist-page/wishlist-page"),
    import("@/wishlist/actions/actions"),
    import("@/social/pages/friends-page/friends-page"),
    import("@/shared/ui/sheet.panel"),
    import("@/app/flows/add-plant/add-plant"),
  ]);
}, 30_000);

const response = (status: number, body: unknown = {}) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const WISH = { id: "w1", name: "Dracaena trifasciata", title: "Dracaena trifasciata" };
const SPECIES = {
  id: "a1",
  latinName: "Dracaena trifasciata",
  germanName: null,
  synonyms: [],
  difficulty: 1,
  standardLevel: 2,
  lightDemandLux: 15000,
  growthMeasure: "height",
  etiolationSigns: "x",
  successCriteria: "y",
  reviewStatus: "reviewed",
};
const SPECIMEN = {
  id: "s1",
  name: "Dracaena trifasciata",
  speciesId: "a1",
  status: "plant",
  locationId: null,
  marker: null,
};
const LINK_HINT = "Der Wunsch „Dracaena trifasciata“ ist mit deiner neuen Pflanze verknüpft.";

interface Options {
  inCatalog?: boolean;
  linkFails?: boolean;
}
const READS: Record<string, unknown> = {
  "/account": {
    id: "1",
    email: "a@example.test",
    displayName: "Lena",
    emailConfirmed: true,
    mayShareWithFriends: true,
  },
  "/wishes/candidates": {
    candidates: [],
    zones: [],
    hint: { text: "Keine offenen Kandidaten.", nextAction: "Erfasse einen Wunsch." },
    duplicates: [],
    unfit: [],
    duplicateHint: null,
    replenishment: {
      buffer: 2,
      zones: [],
      discoverZone: null,
      actions: { discover: false, suggestions: false },
      nextAction: null,
    },
  },
  "/wishes/discarded": {
    discarded: [],
    hint: { text: "Kein Wunsch ist verworfen.", nextAction: "Verwerfen." },
  },
  "/species/a1": SPECIES,
  "/locations": { locations: [] },
  "/light-zones": { zones: [] },
  "/specimens/count": { count: 0, archived: 0 },
  "/specimens/cards": NO_CARDS_PAGE,
  "/specimens/cards/summary": NO_CARDS_SUMMARY,
  "/specimens/archived": { archived: [] },
  "/specimens/distribution": EMPTY_DISTRIBUTION,
};

function server(o: Options = {}) {
  let linked = false;
  const answer = (path: string, post: boolean): Promise<Response> => {
    if (post && path === "/wishes/w1/specimen") {
      if (o.linkFails)
        return response(409, { error: { code: "wish.already_linked", text: "roh vom Server" } });
      linked = true;
      return response(200, { changed: true, hint: { text: LINK_HINT } });
    }
    if (post && path === "/specimens") return response(201, SPECIMEN);
    if (path === "/wishes/bought")
      return response(200, {
        bought: [{ ...WISH, specimenId: linked ? "s1" : null }],
        hint: { text: "1 Wunsch ist als gekauft vermerkt.", nextAction: "Lege ihn an." },
      });
    if (path === "/species")
      return response(200, { species: o.inCatalog === false ? [] : [{ ...SPECIES, hit: null }] });
    return path in READS ? response(200, READS[path]) : response(404);
  };
  const fetchFn = vi.fn<typeof fetch>(async (url, init) =>
    answer(new URL(String(url)).pathname, init?.method === "POST"),
  );
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}
const sent = (f: ReturnType<typeof server>, path: string) =>
  f.mock.calls.filter(([u, i]) => i?.method === "POST" && new URL(String(u)).pathname === path);

/** The main navigation of the shared shell lists every destination as a link (DS-25). */
const SIGNED_IN_KEY = "oidc.user:http://auth/realm:pflanzendex-web";
const tab = (name: string) =>
  within(screen.getByRole("navigation", { name: "Hauptnavigation" })).getByRole("link", { name });

const open = async () => {
  // The keeper signed in: the sign-in library keeps the user with its profile, so the tab's writes are checked against it (US-QS-07).
  mgr.getUser.mockResolvedValue({
    access_token: "tok",
    expired: false,
    profile: { sub: "keeper" },
  });
  window.localStorage.setItem(
    SIGNED_IN_KEY,
    JSON.stringify({ access_token: "tok", profile: { sub: "keeper" } }),
  );
  render(
    <MemoryRouter initialEntries={["/collection?view=wishlist&sheet=bought"]}>
      <App />
    </MemoryRouter>,
  );
  const list = await screen.findByRole("grid", { name: "Gekaufte Wünsche" });
  await userEvent.click(within(list).getByRole("button", { name: /^Pflanze anlegen: / }));
};

beforeEach(() => {
  setViewportWidth(360);
  mgr.getUser.mockReset();
  window.sessionStorage.clear();
  window.sessionStorage.setItem("pflanzendex.silent_tried", "1");
});
afterEach(() => {
  cleanup();
  goOnline();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.removeItem(SIGNED_IN_KEY);
});

/** The create sheet with the long form for the species of the wish (US-QS-32, SG-SHEET-09). */
const createSheet = () => screen.findByRole("dialog", { name: "Pflanze" });
const save = async () => {
  const sheet = await createSheet();
  await userEvent.click(await within(sheet).findByRole("button", { name: "Anlegen" }));
};

describe("US-WUN-05 the species is preselected from the catalog", { timeout: 20000 }, () => {
  it("US-WUN-05 · US-QS-32 the create sheet opens with the long form for the species of the wish and says which wish it belongs to", async () => {
    server();
    await open();
    const sheet = await createSheet();
    // The form's own line: the wish note and the name preview carry the same name, and the form comes in later (#3485).
    const species = await within(sheet).findByText(byTextContent(`Art: ${SPECIES.latinName}`));
    expect(within(species).getByText(SPECIES.latinName).tagName).toBe("I");
    // The line of the page is behind the modal sheet, so the sheet names the wish itself (P-10).
    const note = await within(sheet).findByText(byTextContent(/Wunsch „Dracaena trifasciata“/));
    expect(within(note).getByText(WISH.name).tagName).toBe("I");
    expect(within(sheet).getByRole("button", { name: "Verknüpfung abbrechen" })).toBeTruthy();
  });

  it("US-WUN-05 after creating, the wish is linked to the new specimen and the page of the new plant says so (P-10)", async () => {
    const f = server();
    await open();
    await save();
    await waitFor(() => expect(sent(f, "/wishes/w1/specimen")).toHaveLength(1));
    expect(JSON.parse(String(sent(f, "/wishes/w1/specimen")[0]?.[1]?.body))).toEqual({
      specimenId: "s1",
    });
    // The line stands on the page of the new plant, as a status the keeper sees where they land (P-10).
    const lines = await screen.findAllByText(byTextContent(LINK_HINT));
    const status = lines.find((line) => line.closest("[role='status']") !== null) as HTMLElement;
    expect(status).toBeTruthy();
    // #2175 · SG-TYPE-06: the scientific name in the line is italic.
    expect(within(status).getByText(WISH.name).tagName).toBe("I");
    expect(screen.queryByText(/legst gerade/)).toBeNull();
  });

  it("US-WUN-05 a failing link says so in German and offers a retry on the page of the new plant; the specimen stays (P-10)", async () => {
    const f = server({ linkFails: true });
    await open();
    await save();
    await waitFor(() => expect(sent(f, "/wishes/w1/specimen")).toHaveLength(1));
    // The alert of the link stands on the page of the plant; other alerts may stand beside it (the page of the new plant has
    // no data in this fake server): the one of the link.
    const alert = await waitFor(() => {
      const found = screen
        .queryAllByRole("alert")
        .find((el) => el.textContent?.includes("Pflanze ist angelegt"));
      expect(found).toBeTruthy();
      return found as HTMLElement;
    });
    expect(alert.textContent).toContain("schon mit einer anderen Pflanze verknüpft");
    expect(alert.textContent).not.toContain("roh vom Server");
    fireEvent.click(await within(alert).findByRole("button", { name: "Erneut verknüpfen" }));
    await waitFor(() => expect(sent(f, "/wishes/w1/specimen")).toHaveLength(2));
    expect(sent(f, "/specimens")).toHaveLength(1);
  });

  it("US-QS-30 · US-WUN-05 offline 'Erneut verknüpfen' says why and sends nothing; online it is active", async () => {
    const f = server({ linkFails: true });
    await open();
    await save();
    const retry = await screen.findByRole("button", { name: "Erneut verknüpfen" });
    goOffline();
    expectInactiveOffline(retry);
    await userEvent.click(retry);
    expect(sent(f, "/wishes/w1/specimen")).toHaveLength(1);
    goOnline();
    expect(retry.hasAttribute("aria-disabled")).toBe(false);
  });

  it("US-WUN-05 'Verknüpfung abbrechen' in the sheet drops the link: the next specimen is not linked", async () => {
    const f = server();
    await open();
    const sheet = await createSheet();
    await userEvent.click(
      await within(sheet).findByRole("button", { name: "Verknüpfung abbrechen" }),
    );
    expect(screen.queryByText(/legst gerade/)).toBeNull();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Anlegen" }));
    await waitFor(() => expect(sent(f, "/specimens")).toHaveLength(1));
    expect(sent(f, "/wishes/w1/specimen")).toHaveLength(0);
  });

  it("US-WUN-05 leaving the creation drops the link, so an unrelated specimen is never linked", async () => {
    const f = server();
    await open();
    const sheet = await createSheet();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Abbrechen" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Pflanze" })).toBeNull());
    await userEvent.click(tab("Freunde"));
    await screen.findByRole("heading", { name: "Freunde" });
    await userEvent.click(tab("Entdecken"));
    await userEvent.click(await screen.findByRole("button", { name: "Katalog" }));
    await screen.findByRole("heading", { name: "Katalog" });
    await userEvent.click(await screen.findByRole("button", { name: /Dracaena trifasciata/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Pflanze anlegen" }));
    await save();
    await waitFor(() => expect(sent(f, "/specimens")).toHaveLength(1));
    expect(sent(f, "/wishes/w1/specimen")).toHaveLength(0);
  });
});

describe(
  "US-WUN-05 a species missing in the catalog starts US-BES-01 with the name",
  { timeout: 20000 },
  () => {
    it("US-WUN-05 the catalog search opens with the wish name and says what to do next (P-09)", async () => {
      const f = server({ inCatalog: false });
      await open();
      expect(await screen.findByRole("heading", { name: "Katalog" })).toBeTruthy();
      const search = screen.getByRole("searchbox", { name: /Name/ }) as HTMLInputElement;
      expect(search.value).toBe("Dracaena trifasciata");
      expect(await screen.findByText(/noch nicht im Katalog/)).toBeTruthy();
      expect(f.mock.calls.some(([u]) => String(u).includes("/species?q=Dracaena"))).toBe(true);
      await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
      expect(
        ((await screen.findByRole("textbox", { name: /Lateinischer Name/ })) as HTMLInputElement)
          .value,
      ).toBe("Dracaena trifasciata");
    });
  },
);
