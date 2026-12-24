// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

// A mocked module factory runs only when the module is imported: this records which page chunks a route loads.
const loaded = vi.hoisted(() => ({ pages: [] as string[] }));
vi.mock("../care/measure/measure-page/measure-page", () => {
  loaded.pages.push("care");
  return { MeasurePage: () => null };
});
vi.mock("../light/light-page/light-page", () => {
  loaded.pages.push("light");
  return { LightPage: () => null };
});
vi.mock("../catalog/species-page/species-page", () => {
  loaded.pages.push("catalog");
  return { SpeciesPage: () => null };
});
vi.mock("@/app/destinations/today-area/today-area", () => {
  loaded.pages.push("today-area");
  // The slot of the notice at the top of the further tasks (issue 2702) is drawn, so a test sees what the route wires into it.
  return {
    TodayArea: (props: { lead?: ReactNode }) => (
      <>
        <h1>Heute</h1>
        <div data-testid="today-lead">{props.lead}</div>
      </>
    ),
  };
});
vi.mock("@/app/flows/add-plant/add-plant", () => {
  loaded.pages.push("add-plant");
  return { AddPlant: () => <h2 id="add-plant-title">Pflanze anlegen</h2> };
});
vi.mock("@/app/destinations/account-area/account-area", () => {
  loaded.pages.push("account-area");
  return { AccountArea: () => null };
});
// The collection chunk arrives when its test releases it (issue 1726): a chunk that arrives sooner shows no status.
const chunk = vi.hoisted(() => ({ ready: Promise.resolve() as Promise<void> }));
vi.mock("@/app/destinations/collection-area/collection-area", async (importOriginal) => {
  await chunk.ready;
  return importOriginal<typeof import("@/app/destinations/collection-area/collection-area")>();
});
vi.mock("../pokedex/pokedex-page/pokedex-page", () => {
  loaded.pages.push("pokedex");
  throw new Error("Failed to fetch dynamically imported module");
});

import { AppRoutes } from "./routes";
import { HomeRedirect } from "./destinations/area-parts/simple-routes/route-fallback/home-redirect/home-redirect";
import { forgetFriendCode, keepFriendLink } from "@/shared/platform/browser/friend-link";
import { AddPlant } from "@/app/flows";
import { AccountArea, TodayArea } from "@/app/destinations/area-parts/lazy-areas";
import { captureExpectedErrors } from "@/shared/testing/test-setup/expected-errors";
import { EMPTY_DISTRIBUTION } from "../collection/insights/distribution-test-helpers";
import { NO_CARDS_PAGE, NO_CARDS_SUMMARY } from "../collection/specimens/tests/cards-fake";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

// The reads of the collection view answer in their own shapes (an account without plants), the rest with `answer`; a generic
// answer breaks the view as soon as its request resolves (issue 1629).
const COLLECTION_READS: Record<string, unknown> = {
  "/locations": { locations: [] },
  "/specimens/archived": { archived: [] },
  "/specimens/cards": NO_CARDS_PAGE,
  "/specimens/cards/summary": NO_CARDS_SUMMARY,
  "/specimens/distribution": EMPTY_DISTRIBUTION,
};

const renderAt = (path: string, answer: unknown = { candidates: [], zones: [], hint: null }) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: RequestInfo | URL) =>
      response(200, COLLECTION_READS[new URL(String(url)).pathname] ?? answer),
    ),
  );
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes
        api="http://api.test"
        session={{ token: async () => "tok" } as never}
        account={{ id: "1" } as never}
        onOpen={() => undefined}
        onOpenProfile={() => undefined}
        handOver={{
          newSpecies: null,
          setNewSpecies: () => undefined,
          choose: () => undefined,
          toTheCatalog: () => undefined,
          toAddPlant: () => undefined,
          onCreated: () => undefined,
          startFromWish: () => undefined,
        }}
      />
    </MemoryRouter>,
  );
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  loaded.pages.length = 0;
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("US-QS-07 · DS-08 route-level lazy loading", () => {
  it("US-QS-07 · DS-08 a route shows one loading status while its page chunk loads, after the delay (issue 1697)", async () => {
    let release: () => void = () => undefined;
    chunk.ready = new Promise<void>((resolve) => {
      release = () => resolve();
    });
    renderAt("/collection?view=wishlist");
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    // The route shows the shape of the mode the address names (issue 1727), so its status names the wishlist.
    expect(screen.getByRole("status").textContent).toContain("Wunschliste wird geladen …");
    release();
    await screen.findByRole("heading", { name: /Wunschliste/ });
  });

  it("US-QS-14 · DS-08 a route whose chunk arrives within the delay shows no loading status (issue 1726)", async () => {
    renderAt("/collection?view=wishlist");
    expect(screen.queryByRole("status")).toBeNull();
    await screen.findByRole("heading", { name: /Wunschliste/ });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("US-QS-07 · DS-08 a first load of the wishlist mode does not load the chunks of the other modes (issue 1645)", async () => {
    renderAt("/collection?view=wishlist");
    await screen.findByRole("heading", { name: /Wunschliste/ });
    expect(loaded.pages).not.toContain("pokedex");
    expect(loaded.pages).not.toContain("catalog");
    expect(loaded.pages).not.toContain("light");
    expect(loaded.pages).not.toContain("care");
  });

  it("US-QS-07 · DS-08 a failed page chunk shows an error with retry instead of a blank page", async () => {
    // The mocked species page chunk throws on purpose; vitest wraps that in its mocking error.
    const errors = captureExpectedErrors("Failed to fetch dynamically imported module");
    renderAt("/collection?view=species");
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Die Seite konnte nicht geladen werden",
    );
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    errors.expectBoundaryLogged();
  });

  it("US-QS-14 · DS-08 the Sammlung in plants mode does not load the species page chunk", async () => {
    renderAt("/collection?view=plants");
    await screen.findByRole("heading", { name: "Sammlung" });
    expect(loaded.pages).not.toContain("pokedex");
  });

  it("US-QS-14 · the old Pokédex address and its sub-paths open the species mode of the Sammlung", async () => {
    // The mocked species page chunk throws on purpose; vitest wraps that in its mocking error.
    const errors = captureExpectedErrors("Failed to fetch dynamically imported module");
    // The species page chunk is mocked to fail: only the species mode requests it, so an alert proves the redirect.
    renderAt("/pokedex/irgendwas");
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Die Seite konnte nicht geladen werden",
    );
    errors.expectBoundaryLogged();
  });

  it("US-QS-16 · DS-08 the root address leads to Heute, whose chunk is in hand once it shows", async () => {
    renderAt("/");
    expect(await screen.findByRole("heading", { name: "Heute" })).toBeTruthy();
    expect(TodayArea.loaded()).not.toBeNull();
  });

  it("US-QS-32 an unknown address shows the not-found view inside the frame, not Heute (F-0058)", async () => {
    renderAt("/gibt-es-nicht");
    expect(
      await screen.findByRole("heading", { level: 2, name: "Diese Seite gibt es nicht" }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Heute" })).toBeNull();
    expect(screen.getByRole("button", { name: "Zu Heute" })).toBeTruthy();
  });

  it("US-QS-07 the new-plant form chunk is requested before the form opens, so the form shows at once (issue 1645)", async () => {
    renderAt("/collection?view=plants");
    await screen.findByRole("heading", { name: "Sammlung" });
    // The shell is idle a moment later: the form's chunk is in hand before any tap on "+".
    await waitFor(() => expect(AddPlant.loaded()).not.toBeNull());
    cleanup();
    renderAt("/collection/new");
    expect(screen.getByRole("heading", { name: "Pflanze anlegen" })).toBeTruthy();
  });

  it("US-QS-07 the destination chunks are in hand once the shell is idle, without a visit (issue 1645)", async () => {
    renderAt("/collection?view=plants");
    await screen.findByRole("heading", { name: "Sammlung" });
    // Konto is not on this screen: its chunk comes from the idle preload of the shell (issue 1645).
    await waitFor(() => expect(AccountArea.loaded()).not.toBeNull());
  });
});

describe("US-QS-27 · issue 2702 the banner after an update on Heute", () => {
  it("US-QS-27 · SG-LIST-01 the route wires the banner as the notice at the top of the further tasks, not as a block above the area", async () => {
    // Every line is unseen and calm mode is off: the banner shows (US-QS-27).
    window.localStorage.setItem("pflanzendex.news-seen-lines", "[]");
    renderAt("/today", { calmMode: false });
    const lead = await screen.findByTestId("today-lead");
    expect(await within(lead).findByText("Neu in PflanzenDéx")).toBeTruthy();
    expect(screen.getAllByText("Neu in PflanzenDéx")).toHaveLength(1);
  });
});

describe("US-QS-16 · issue 2230 the root address has no empty frame", () => {
  it("US-QS-16 · issue 2230 the root address holds the skeleton of Heute while it redirects, its title in place", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <HomeRedirect accountId="a1" />
      </MemoryRouter>,
    );
    const title = screen.getByRole("heading", { level: 1, name: "Heute" });
    expect(title.hasAttribute("data-route-fallback")).toBe(true);
  });

  it("US-SOZ-01 IL-7 the root address leads to Freunde while a kept link waits, else to Heute", () => {
    const whereTo = () => {
      render(
        <MemoryRouter initialEntries={["/"]}>
          <Routes>
            <Route path="/" element={<HomeRedirect accountId="a1" />} />
            <Route path="/friends" element={<p>Freunde-Seite</p>} />
            <Route path="/today" element={<p>Heute-Seite</p>} />
          </Routes>
        </MemoryRouter>,
      );
      return screen.queryByText("Freunde-Seite") ? "friends" : "today";
    };
    expect(whereTo()).toBe("today");
    cleanup();
    window.history.replaceState(null, "", "/#friend-code=ABCDEFGHJKMNPQRSTVWXYZ01");
    keepFriendLink();
    try {
      expect(whereTo()).toBe("friends");
    } finally {
      forgetFriendCode();
      window.sessionStorage.clear();
    }
  });
});
