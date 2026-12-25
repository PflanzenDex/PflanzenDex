// @vitest-environment jsdom
import { useEffect, type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigationType } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { PROGRESS_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { handOverRoutes, type HandOver } from "./hand-over-routes";

// The areas and the species page are parts with tests of their own: here they are doubles, so the test sees what the route
// wires: which element shows where, and whether the list beside a page is the same instance (US-QS-32, DS-59, SG-NAV-04).
const mounts = vi.hoisted(() => ({ collection: 0, discover: 0, cards: 0 }));
vi.mock("../../area-parts/lazy-areas", () => {
  const Area = (kind: "collection" | "discover") =>
    function Area(props: { page?: ReactNode; account?: string }) {
      useEffect(() => {
        mounts[kind] += 1;
      }, []);
      return (
        <LayerHost page={props.page}>
          <h1 data-testid="area" data-account={props.account ?? ""}>
            {kind}
          </h1>
          <Link to={`/${kind}/species/a2?view=x`}>zweite</Link>
        </LayerHost>
      );
    };
  return { CollectionArea: Area("collection"), DiscoverArea: Area("discover") };
});
vi.mock("@/catalog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/catalog")>()),
  SpeciesPage: (props: { openId?: string | null; tab?: string; embedded?: boolean }) => (
    <h2 data-testid="page">{`${props.tab ?? ""} ${props.openId ?? ""} ${props.embedded === true ? "embedded" : "page"}`}</h2>
  ),
}));

vi.mock("@/pokedex", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/pokedex")>()),
  CollectorCardsPage: function Grid() {
    useEffect(() => {
      mounts.cards += 1;
    }, []);
    return (
      <>
        <h1 data-testid="grid">cards</h1>
        <Link to="/collection/card/Aloe%20vera">Kachel</Link>
      </>
    );
  },
  CollectorCardPage: (props: { embedded: boolean }) => (
    <h2 data-testid="card">{`collector ${props.embedded ? "embedded" : "page"}`}</h2>
  ),
}));
vi.mock("@/discover", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/discover")>()),
  SuggestionCardPage: (props: { embedded: boolean }) => (
    <h2 data-testid="card">{`suggestion ${props.embedded ? "embedded" : "page"}`}</h2>
  ),
}));

const handOver: HandOver = {
  newSpecies: null,
  setNewSpecies: () => undefined,
  choose: () => undefined,
  toTheCatalog: () => undefined,
  toAddPlant: () => undefined,
  onCreated: () => undefined,
  startFromWish: () => undefined,
};

/** Shows the address the render stands at, so a test sees where a redirect led. */
function Where() {
  const { pathname, search } = useLocation();
  const type = useNavigationType();
  return <output data-testid="where" data-type={type}>{`${pathname}${search}`}</output>;
}

const app = (at: string, h: HandOver = handOver) => (
  <MemoryRouter initialEntries={[at]}>
    <Routes>{handOverRoutes("http://api", async () => "tok", h)}</Routes>
    <Where />
  </MemoryRouter>
);

const pane = () => document.querySelector("[data-page-pane]");

beforeEach(() => {
  mounts.collection = 0;
  mounts.discover = 0;
  mounts.cards = 0;
});
afterEach(cleanup);

describe("US-QS-32 · DS-59 · SG-NAV-04 a pushed species page is a page below 1024 px and the pane of its tab's list from 1024 px", () => {
  it.each([
    ["collection", "/collection/species/a1?view=species"],
    ["discover", "/discover/species/a1?view=catalog"],
  ])(
    "US-QS-32 from 1024 px the %s page stands in the pane beside the area of its tab",
    async (tab, at) => {
      setViewportWidth(1280);
      render(app(at));
      expect((await screen.findByTestId("area")).textContent).toBe(tab);
      expect(pane()?.textContent).toBe(`${tab} a1 embedded`);
    },
  );

  it.each([
    ["collection", "/collection/species/a1?view=species"],
    ["discover", "/discover/species/a1?view=catalog"],
  ])(
    "US-QS-32 below 1024 px the %s page is the page of its own: no area beside it, no pane",
    async (tab, at) => {
      setViewportWidth(768);
      render(app(at));
      expect((await screen.findByTestId("page")).textContent).toBe(`${tab} a1 page`);
      expect(screen.queryByTestId("area")).toBeNull();
      expect(pane()).toBeNull();
    },
  );

  it("US-QS-32 from 1024 px the area is the same one for its list and for a page: choosing a species keeps the list's state (scroll, loaded rows)", async () => {
    setViewportWidth(1280);
    render(app("/collection/species/a1?view=species"));
    await screen.findByTestId("area");
    await userEvent.click(screen.getByRole("link", { name: "zweite" }));
    expect(pane()?.textContent).toBe("collection a2 embedded");
    expect(mounts.collection).toBe(1);
  });

  it("US-QS-32 the list of a tab without a page shows no pane", async () => {
    setViewportWidth(1280);
    render(app("/collection?view=species"));
    expect((await screen.findByTestId("area")).textContent).toBe("collection");
    expect(pane()).toBeNull();
  });

  it("US-QS-32 a page that is chosen in the list of its tab keeps that list: the route of the list and of a page share one area (from 1024 px)", async () => {
    setViewportWidth(1280);
    render(app("/collection?view=species"));
    await screen.findByTestId("area");
    await userEvent.click(screen.getByRole("link", { name: "zweite" }));
    expect(pane()?.textContent).toBe("collection a2 embedded");
    expect(mounts.collection).toBe(1);
  });
});

describe("US-ENT-01 Entdecken gets the signed-in account, so its deck keeps the card in front on this device under it (issue 2067)", () => {
  it("US-ENT-01 the area of Entdecken receives the account of the hand-over; without one it receives none", async () => {
    setViewportWidth(1280);
    const signedIn = render(app("/discover?view=suggestions", { ...handOver, account: "acc-1" }));
    expect((await screen.findByTestId("area")).getAttribute("data-account")).toBe("acc-1");
    signedIn.unmount();
    render(app("/discover?view=suggestions"));
    expect((await screen.findByTestId("area")).getAttribute("data-account")).toBe("");
  });
});

describe("US-QS-32 · HIG object details the details of a card ('Mehr') are a page of the tab of the card", () => {
  it.each([
    ["collection", "/collection/card/Ficus%20benjamina?view=species", "collector"],
    ["discover", "/discover/card/Aloe%20vera?view=suggestions", "suggestion"],
  ])(
    "US-QS-32 below 1024 px the card page of %s is the page of its own: no area beside it, no pane",
    async (_tab, at, page) => {
      setViewportWidth(360);
      render(app(at));
      expect((await screen.findByTestId("card")).textContent).toBe(`${page} page`);
      expect(screen.queryByTestId("area")).toBeNull();
      expect(pane()).toBeNull();
    },
  );

  it.each([
    ["collection", "/collection/card/Ficus%20benjamina", "collector", "grid"],
    ["discover", "/discover/card/Aloe%20vera?view=suggestions", "suggestion", "area"],
  ])(
    "US-QS-32 · US-POK-01 from 1024 px the card page of %s stands in the pane beside its list",
    async (_tab, at, page, list) => {
      setViewportWidth(1280);
      render(app(at));
      await screen.findByTestId(list);
      expect(pane()?.textContent).toBe(`${page} embedded`);
    },
  );

  it("US-POK-01 /collection/cards is the grid of the collector cards, with no area and no pane beside it", async () => {
    setViewportWidth(1280);
    render(app("/collection/cards"));
    expect((await screen.findByTestId("grid")).textContent).toBe("cards");
    expect(screen.queryByTestId("area")).toBeNull();
    expect(pane()).toBeNull();
  });

  it("US-POK-01 · DS-59 from 1024 px a tile opens its card beside the same grid, which keeps what it showed", async () => {
    setViewportWidth(1280);
    render(app("/collection/cards"));
    await userEvent.click(await screen.findByRole("link", { name: "Kachel" }));
    expect((await screen.findByTestId("card")).textContent).toBe("collector embedded");
    expect(mounts.cards).toBe(1);
  });

  it("US-QS-32 each tab shows only the card page of its own kind, and the card page is no species page", async () => {
    setViewportWidth(360);
    render(app("/discover/card/Aloe%20vera?view=suggestions"));
    expect((await screen.findByTestId("card")).textContent).toBe("suggestion page");
    expect(screen.queryByTestId("page")).toBeNull();
  });
});

describe("US-QS-32 · FX-41.2 the page of a plant has its own address, and the old addresses of its layers and forms lead to it", () => {
  it("US-QS-32 /collection/plant/<id> renders the one area of the Sammlung, at every width, with no species page", async () => {
    for (const width of [360, 1280]) {
      setViewportWidth(width);
      const view = render(app("/collection/plant/e1?tab=pflege"));
      expect((await screen.findByTestId("area")).textContent).toBe("collection");
      expect(screen.queryByTestId("page")).toBeNull();
      expect(screen.getByTestId("where").textContent).toBe("/collection/plant/e1?tab=pflege");
      view.unmount();
    }
  });

  it.each([
    ["the old layer of a plant", "/collection?view=plants&sheet=plant-e1", "/collection/plant/e1"],
    [
      "the old layer with its tab and part",
      "/collection?view=plants&sheet=plant-e1&tab=pflege&teil=profil",
      "/collection/plant/e1?tab=pflege&teil=profil",
    ],
    [
      "the old care profile layer",
      "/collection?view=plants&sheet=profil-e1",
      "/collection/plant/e1?page=care-profile&tab=pflege",
    ],
    [
      "the old notes layer",
      "/collection?view=plants&sheet=notes-e1",
      "/collection/plant/e1?page=notes",
    ],
    [
      "the old observations layer",
      "/collection?view=plants&sheet=signs-e1&tab=pflege",
      "/collection/plant/e1?tab=pflege&page=signs",
    ],
    [
      "the old form of a plant",
      "/collection?view=plants&form=marker&plant=e1&tab=pflege",
      "/collection/plant/e1?form=marker&plant=e1&tab=pflege",
    ],
  ])(
    "US-QS-32 %s redirects to the page of the plant, and the entry is replaced",
    async (_name, old, now) => {
      setViewportWidth(360);
      render(app(old));
      await screen.findByTestId("area");
      expect(screen.getByTestId("where").textContent).toBe(now);
    },
  );

  it("US-QS-32 a form that was opened from the archive keeps the list", async () => {
    setViewportWidth(360);
    const archive = "/collection?view=plants&form=catch-date&plant=e9&origin=archive";
    render(app(archive));
    await screen.findByTestId("area");
    expect(screen.getByTestId("where").textContent).toBe(archive);
  });

  it("US-BES-07 the old address of the archive layer leads to the archive page (issue 1855)", async () => {
    setViewportWidth(360);
    render(app("/collection?view=plants&sheet=archive"));
    await screen.findByTestId("area");
    expect(screen.getByTestId("where").textContent).toBe("/collection/archive");
  });

  it("US-BES-05 the old address of a species of the comparison leads to its species page, with the order kept (issue 1934)", async () => {
    setViewportWidth(1280);
    render(app("/collection?view=species&sort=difficulty&sheet=compare-s1"));
    await screen.findByTestId("area");
    expect(screen.getByTestId("where").textContent).toBe(
      "/collection/species/s1?view=species&sort=difficulty",
    );
  });
});

describe("US-QS-32 · US-EQU-01 the page of a device has its own address, and the old address of its layer leads to it", () => {
  it("US-QS-32 /collection/device/<id> renders the one area of the Sammlung, at every width, with no species page", async () => {
    for (const width of [360, 1280]) {
      setViewportWidth(width);
      const view = render(app("/collection/device/e1"));
      expect((await screen.findByTestId("area")).textContent).toBe("collection");
      expect(screen.queryByTestId("page")).toBeNull();
      expect(screen.getByTestId("where").textContent).toBe("/collection/device/e1");
      view.unmount();
    }
  });

  it("US-QS-32 the old layer of a device redirects to its page, and the entry is replaced", async () => {
    setViewportWidth(360);
    render(app("/collection?view=equipment&sheet=item-e1"));
    await screen.findByTestId("area");
    expect(screen.getByTestId("where").textContent).toBe("/collection/device/e1");
  });

  it("US-QS-32 the old sheet of the list redirects to the page of the list, filtered when the sheet was", async () => {
    setViewportWidth(360);
    for (const [old, page] of [
      ["/collection?view=equipment&sheet=items", "/collection/devices"],
      ["/collection?sheet=items&tab=unpriced", "/collection/devices?tab=unpriced"],
    ] as const) {
      const view = render(app(old));
      expect((await screen.findByTestId("area")).textContent).toBe("collection");
      expect(screen.getByTestId("where").textContent).toBe(page);
      view.unmount();
    }
  });

  it("US-QS-32 the sheets of a task of the equipment keep their address", async () => {
    setViewportWidth(360);
    for (const sheet of ["new", "edit"]) {
      const address = `/collection?view=equipment&sheet=${sheet}`;
      const view = render(app(address));
      await screen.findByTestId("area");
      expect(screen.getByTestId("where").textContent).toBe(address);
      view.unmount();
    }
  });
});

const PARTS = "/collection?view=equipment&sheet=";
const PLACES = "/collection?view=plants&manage=locations";

describe("US-QS-32 · US-EQU-09 · US-LIC-06 a topic of the Sammlung that is only read has its own address", () => {
  it("US-QS-32 each read page renders the one area of the Sammlung, at every width, with no species page", async () => {
    for (const width of [360, 1280]) {
      setViewportWidth(width);
      for (const path of [
        "costs",
        "needs",
        "lamps",
        "sensors",
        "equipment-wishes",
        "light-reference",
      ]) {
        const view = render(app(`/collection/${path}`));
        expect((await screen.findByTestId("area")).textContent).toBe("collection");
        expect(screen.queryByTestId("page")).toBeNull();
        expect(screen.getByTestId("where").textContent).toBe(`/collection/${path}`);
        view.unmount();
      }
    }
  });

  it.each([
    [`${PARTS}costs`, "/collection/costs"],
    [`${PARTS}needs`, "/collection/needs"],
    [`${PARTS}lamps`, "/collection/lamps"],
    [`${PARTS}sensors`, "/collection/sensors"],
    [`${PARTS}wishes`, "/collection/equipment-wishes"],
    ["/collection?sheet=costs", "/collection/costs"],
    [`${PARTS}new-equipment-wish`, "/collection/equipment-wishes?sheet=new-equipment-wish"],
    [`${PLACES}&sheet=reference`, "/collection/light-reference"],
    ["/collection?manage=locations&sheet=reference", "/collection/light-reference"],
    [`${PLACES}&sheet=hints`, `${PLACES}&list=locations`],
  ])("US-QS-32 the old address %s leads to %s, and the entry is replaced", async (old, page) => {
    setViewportWidth(360);
    render(app(old));
    await screen.findByTestId("area");
    const where = screen.getByTestId("where");
    expect(where.textContent).toBe(page);
    expect(where.getAttribute("data-type")).toBe("REPLACE");
  });

  // "Noch nicht gezählt" is a section of the progress page, which the topic routes hold (US-POK-06, owner Q-98).
  it("US-POK-06 · US-QS-32 the old sheet 'uncounted' leads to the page Fortschritt, and the entry is replaced", async () => {
    setViewportWidth(360);
    render(
      <MemoryRouter initialEntries={["/collection?view=species&sheet=uncounted"]}>
        <Routes>
          {handOverRoutes("http://api", async () => "tok", handOver)}
          <Route path={PROGRESS_PATH} element={<p data-testid="progress" />} />
        </Routes>
        <Where />
      </MemoryRouter>,
    );
    await screen.findByTestId("progress");
    const where = screen.getByTestId("where");
    expect(where.textContent).toBe("/collection/progress");
    expect(where.getAttribute("data-type")).toBe("REPLACE");
  });
});
