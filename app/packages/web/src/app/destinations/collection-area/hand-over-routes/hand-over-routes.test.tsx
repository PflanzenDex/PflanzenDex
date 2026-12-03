// @vitest-environment jsdom
import { useEffect, type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { handOverRoutes, type HandOver } from "./hand-over-routes";

// The areas and the species page are parts with tests of their own: here they are doubles, so the test sees what the route
// wires: which element shows where, and whether the list beside a page is the same instance (US-QS-32, DS-59, SG-NAV-04).
const mounts = vi.hoisted(() => ({ collection: 0, discover: 0 }));
vi.mock("../../area-parts/lazy-areas", () => {
  const Area = (kind: "collection" | "discover") =>
    function Area(props: { page?: ReactNode }) {
      useEffect(() => {
        mounts[kind] += 1;
      }, []);
      return (
        <LayerHost page={props.page}>
          <h1 data-testid="area">{kind}</h1>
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

const handOver: HandOver = {
  newSpecies: null,
  setNewSpecies: () => undefined,
  choose: () => undefined,
  toTheCatalog: () => undefined,
  toAddPlant: () => undefined,
  onCreated: () => undefined,
  startFromWish: () => undefined,
};

const app = (at: string) => (
  <MemoryRouter initialEntries={[at]}>
    <Routes>
      {handOverRoutes(
        "http://api",
        async () => "tok",
        handOver,
        () => undefined,
      )}
    </Routes>
  </MemoryRouter>
);

const pane = () => document.querySelector("[data-page-pane]");

beforeEach(() => {
  mounts.collection = 0;
  mounts.discover = 0;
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
