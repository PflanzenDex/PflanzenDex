// @vitest-environment jsdom
import { cleanup, render as renderPlain, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import type { SammlungShape } from "../../sammlung-view";
import { CollectionRouteSkeleton } from "./collection-area.skeleton";
import { CollectionModeSkeleton } from "./collection-mode-body/collection-mode-body";

/** The frame of the shape reads the address (the room of a layer on its way, US-QS-32), so a shape renders inside a router. */
const render = (ui: ReactElement) => renderPlain(<MemoryRouter>{ui}</MemoryRouter>);

afterEach(cleanup);

const shape = (over: Partial<SammlungShape> = {}): SammlungShape => ({
  view: "plants",
  sort: "pokedex",
  group: "all",
  managing: false,
  ...over,
});

/** Each mode of the address with the label of the mode's own loading state (US-QS-14, issue 1727). */
const MODES: [string, SammlungShape, string][] = [
  ["the plants", shape(), "Sammlung wird geladen …"],
  ["the plants grouped by care phase", shape({ group: "phase" }), "Pflegephasen werden geladen …"],
  ["the species (Pokédex)", shape({ view: "species" }), "Arten werden geladen …"],
  [
    "the species ordered by difficulty",
    shape({ view: "species", sort: "difficulty" }),
    "Arten werden geladen …",
  ],
  ["the wishlist", shape({ view: "wishlist" }), "Wunschliste wird geladen …"],
  ["the equipment", shape({ view: "equipment" }), "Geräte werden geladen …"],
  ["the locations", shape({ managing: true }), "Standorte und Lichtzonen werden geladen …"],
];

describe("CollectionRouteSkeleton (US-QS-14, DS-52, DS-57, issue 1727)", () => {
  it("US-QS-14 issue 1727 · the title 'Sammlung' stands at once as the one h1, the blocks wait for the delay", async () => {
    render(<CollectionRouteSkeleton shape={shape()} />);
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]?.textContent).toBe("Sammlung");
    expect(headings[0]?.hasAttribute("data-route-fallback")).toBe(true);
    expect(screen.queryByRole("status")).toBeNull();
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it.each(MODES)(
    "US-QS-14 issue 1727 · the route skeleton has the shape of %s, the address names it",
    async (_name, mode, label) => {
      await expectOneLoadingStatus(
        <MemoryRouter>
          <CollectionRouteSkeleton shape={mode} />
        </MemoryRouter>,
        label,
      );
    },
  );

  it("US-QS-32 the species keep the place of the two rows above the search (issue 2252)", async () => {
    const { container } = render(<CollectionModeSkeleton shape={shape({ view: "species" })} />);
    await screen.findByRole("status");
    expect(container.querySelectorAll("[data-skeleton='rank'] li")).toHaveLength(2);
  });

  it("US-QS-14 issue 1727 · a fast load draws no block: the header keeps its height, the blocks wait for the delay (DS-52, DS-57)", async () => {
    const { container } = render(<CollectionRouteSkeleton shape={shape({ view: "species" })} />);
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(0);
    expect(container.querySelector(".size-11")).not.toBeNull();
    expect(container.querySelector(".h-\\[52px\\]")).not.toBeNull();
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
  });

  it("US-QS-32 the locations: their title and way back stand in the header, as the loaded view has them, with no switch and no '+' (issue 2252)", () => {
    const { container } = render(<CollectionRouteSkeleton shape={shape({ managing: true })} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Standorte und Lichtzonen");
    expect(screen.getByRole("link", { name: "Zurück zur Sammlung" })).toBeTruthy();
    expect(container.querySelector("[data-page-header] .size-11")).toBeNull();
  });

  it.each(MODES.filter(([, mode]) => !mode.managing))(
    'US-QS-32 %s: nothing but the switch stands under the title, and the bar keeps the room of "+" alone (issue 3070)',
    (_name, mode) => {
      const { container } = render(<CollectionRouteSkeleton shape={mode} />);
      expect(container.querySelector(".h-5.w-24")).toBeNull();
      // One box in the bar, the button's own (44 px, painted 36 px in the top bar): the menu comes with the content, left of
      // it, so nothing moves (SG-HEAD-05).
      const room = container.querySelectorAll("[data-page-header] .size-11");
      expect(room).toHaveLength(1);
      expect(room[0]?.className).toContain("page-bar:py-1");
      expect(container.querySelector(".h-11.w-24")).toBeNull();
    },
  );

  it("US-QS-14 issue 1727 · no number is shown while the Sammlung loads (P-08)", async () => {
    render(<CollectionRouteSkeleton shape={shape({ view: "wishlist" })} />);
    expect((await screen.findByRole("status")).textContent).not.toMatch(/\d/);
  });
});

describe("CollectionModeSkeleton (US-QS-14, DS-57, issue 1727)", () => {
  it("US-QS-14 issue 1727 · the mode's body shows after the delay and never twice", async () => {
    render(<CollectionModeSkeleton shape={shape({ view: "equipment" })} />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Geräte werden geladen");
  });
});

describe("US-QS-14 · US-QS-32 the loading shape of the Sammlung lists is the loaded shape (FX-35 step 5)", () => {
  it.each([
    ["the species", shape({ view: "species" })],
    ["the wishlist", shape({ view: "wishlist" })],
  ])(
    "US-QS-14 · US-QS-32 %s: the loading rows are 56 px thumbnails in one group, so the cold load does not shift",
    async (_name, mode) => {
      const { container } = render(<CollectionModeSkeleton shape={mode} />);
      await screen.findByRole("status");
      const thumbs = [...container.querySelectorAll('[class~="size-[56px]"]')];
      expect(thumbs.length).toBeGreaterThan(0);
      expect(new Set(thumbs.map((thumb) => thumb.closest("ul"))).size).toBe(1);
    },
  );

  it("US-QS-32 · SG-STATE-02 the plants: the loading is the opener row above one group of 56 px object rows, no tile grid", async () => {
    const { container } = render(<CollectionModeSkeleton shape={shape()} />);
    await screen.findByRole("status");
    // The loaded list is one column of object rows (SG-LIST-03), so the skeleton is not a grid of tiles.
    expect(container.querySelector('[class*="grid-cols"]')).toBeNull();
    const groups = container.querySelectorAll("ul");
    expect(groups).toHaveLength(2);
    // The opener row "Lichtzonen" comes first: one row, its title and meta line, and the room of its chevron.
    const opener = groups[0] as HTMLElement;
    expect(opener.querySelectorAll("li")).toHaveLength(1);
    expect(opener.querySelectorAll("[data-skeleton-line]")).toHaveLength(2);
    expect(opener.querySelector('[class~="size-[56px]"]')).toBeNull();
    // The rows below it are the shared object rows with the 56 px thumbnail, as the species and the wishlist draw them.
    const rows = groups[1] as HTMLElement;
    expect(rows.querySelectorAll("li").length).toBeGreaterThanOrEqual(3);
    expect(rows.querySelectorAll('[class~="size-[56px]"]')).toHaveLength(
      rows.querySelectorAll("li").length,
    );
  });

  it.each([
    ["the plants", shape()],
    ["the species", shape({ view: "species" })],
    ["the species by difficulty", shape({ view: "species", sort: "difficulty" })],
  ])(
    "US-QS-32 · SG-STATE-02 %s: the loading keeps the line of the list's heading above its rows (issue 3070)",
    async (_name, mode) => {
      const { container } = render(<CollectionModeSkeleton shape={mode} />);
      await screen.findByRole("status");
      const rows = [...container.querySelectorAll("ul")].at(-1) as HTMLElement;
      expect(rows.previousElementSibling?.querySelector("[data-skeleton-line]")).not.toBeNull();
    },
  );

  it("US-QS-32 · SG-STATE-02 the plants: the loading says it loads once, with no number in it (P-08)", async () => {
    render(<CollectionModeSkeleton shape={shape()} />);
    const status = await screen.findByRole("status");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(status.textContent).toBe("Sammlung wird geladen …");
  });

  it("US-QS-14 · US-QS-32 · US-SUB-01 the equipment: the loading shows the seven rows of one group, as the overview does", async () => {
    const { container } = render(<CollectionModeSkeleton shape={shape({ view: "equipment" })} />);
    await screen.findByRole("status");
    expect(container.querySelectorAll("ul")).toHaveLength(1);
    expect(container.querySelectorAll("ul > li")).toHaveLength(7);
  });
});
