// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { Tiles, type CategoryCount } from "./tiles";

const ready = (count: number): CategoryCount => ({ status: "ready", count });

function renderTiles(treatments: CategoryCount) {
  render(
    <MemoryRouter>
      <Tiles treatments={treatments} watering={ready(0)} hints={ready(1)} />
    </MemoryRouter>,
  );
  return within(screen.getByRole("list", { name: "Themen" }));
}

afterEach(() => {
  cleanup();
});

describe("US-QS-32 category tiles of Heute: the count agrees with the label", () => {
  it("US-QS-32 one open treatment reads 'Behandlung', and the accessible name has a space after the number", () => {
    const tiles = renderTiles(ready(1));
    expect(tiles.getByRole("link", { name: "1 Behandlung" }).textContent).toBe("1 Behandlung");
  });

  it("US-QS-32 zero and several open treatments read 'Behandlungen'", () => {
    expect(renderTiles(ready(0)).getByRole("link", { name: "0 Behandlungen" })).toBeTruthy();
    cleanup();
    expect(renderTiles(ready(2)).getByRole("link", { name: "2 Behandlungen" })).toBeTruthy();
  });

  it("US-QS-32 a count that is still loading reads as the plural, not as 'Behandlung'", () => {
    const tiles = renderTiles({ status: "pending", count: undefined });
    expect(tiles.getByRole("link", { name: /Behandlungen$/ })).toBeTruthy();
  });

  it("US-QS-32 · F-0023 a failed load never reads 'Behandlung' beside its value 'unbekannt', even with a stored count of one", () => {
    const tiles = renderTiles({ status: "error", count: 1 });
    expect(tiles.getByRole("link", { name: "unbekannt Behandlungen" })).toBeTruthy();
    expect(tiles.queryByRole("link", { name: /Behandlung$/ })).toBeNull();
  });

  it("US-QS-32 Gießen and Fehlt noch need no plural: the label stays as it is at any count", () => {
    const tiles = renderTiles(ready(1));
    expect(tiles.getByRole("link", { name: "0 Gießen" })).toBeTruthy();
    expect(tiles.getByRole("link", { name: "1 Fehlt noch" })).toBeTruthy();
  });
});

describe("US-QS-32 the category tiles are neutral (SG-COLOR-02, SG-LIST-05)", () => {
  it("US-QS-32 a tile is on the card colour with foreground text and no green outline", () => {
    const tiles = renderTiles(ready(2));
    const cls = tiles.getByRole("link", { name: "2 Behandlungen" }).className;
    expect(cls).toContain("bg-card");
    expect(cls).toContain("border-transparent");
    expect(cls).toContain("text-foreground");
    expect(cls).not.toContain("text-primary");
    expect(cls).not.toMatch(/border-primary/);
  });

  it("US-QS-32 a count of zero is regular and muted, not styled as a number to tap", () => {
    const tiles = renderTiles(ready(1));
    const zero = tiles.getByRole("link", { name: /Wassergaben|Gießen/ });
    expect(zero.querySelector("span")?.className).toContain("text-muted-foreground");
    expect(zero.querySelector("span")?.className).not.toContain("font-semibold");
  });
});

describe("US-QS-32 · F-0022 · F-0023 the tiles are neutral tiles: group fill, tile radius, and a zero differs from an unknown count (SG-COLOR-01, SG-LIST-05, SG-SHAPE-01)", () => {
  it("US-QS-32 · F-0022 · SG-SHAPE-01 a tile has the tile radius of 16 px, not the 14 px of a control and not a pill", () => {
    const tiles = renderTiles(ready(2));
    const cls = tiles.getByRole("link", { name: "2 Behandlungen" }).className.split(" ");
    expect(cls).toContain("rounded-tile");
    expect(cls).not.toContain("rounded-control");
    expect(cls).not.toContain("rounded-pill");
  });

  it("US-QS-32 · F-0022 a tile keeps the fill of a group of rows and has no border colour of its own", () => {
    const cls = renderTiles(ready(2)).getByRole("link", { name: "2 Behandlungen" }).className;
    expect(cls).toContain("bg-card");
    expect(cls).toContain("border-transparent");
    expect(cls).not.toMatch(/bg-(primary|accent)|text-primary|border-primary/);
  });

  it("US-QS-32 · F-0023 · SG-LIST-05 zero is a muted regular 0 and an unknown count says 'unbekannt': they look different", () => {
    const zero = renderTiles(ready(0)).getByRole("link", { name: "0 Behandlungen" });
    const zeroValue = zero.querySelector("span") as HTMLElement;
    expect(zeroValue.textContent).toBe("0");
    expect(zeroValue.className).toContain("text-muted-foreground");
    expect(zeroValue.className).toContain("tabular-nums");
    cleanup();
    const unknown = renderTiles({ status: "error", count: undefined }).getByRole("link", {
      name: "unbekannt Behandlungen",
    });
    const unknownValue = unknown.querySelector("span") as HTMLElement;
    expect(unknownValue.textContent).toBe("unbekannt");
    expect(unknownValue.className).not.toBe(zeroValue.className);
    expect(unknownValue.className).not.toContain("tabular-nums");
  });

  it("US-QS-32 · F-0023 a count of work is semibold, so only it stands out from the zero beside it", () => {
    const tiles = renderTiles(ready(3));
    const count = tiles.getByRole("link", { name: "3 Behandlungen" }).querySelector("span");
    expect(count?.className).toContain("font-semibold");
    expect(count?.className).not.toContain("text-muted-foreground");
  });

  it("US-QS-32 · F-0030 · SG-TYPE-07 the count and its word are one text in the accessible name, and the word never breaks inside itself (a label of two words may wrap between them)", () => {
    const tile = renderTiles(ready(12)).getByRole("link", { name: "12 Behandlungen" });
    const word = tile.querySelectorAll("span")[1] as HTMLElement;
    expect(word.className).toContain("[overflow-wrap:normal]");
    expect(word.className).not.toContain("break-all");
  });

  it("US-QS-32 · F-0028 · SG-SHAPE-07 the tiles are 12 px apart and set no distance to the section above them: the page does", () => {
    renderTiles(ready(2));
    const grid = screen.getByRole("list", { name: "Themen" });
    expect(grid.className).toContain("gap-3");
    expect(grid.className).not.toMatch(/(^|\s)m[tby]?-[1-9]/);
  });
});

describe("US-QS-18 Q-39 the tile Behandlungen is always there (issue 1875)", () => {
  it.each<[string, CategoryCount]>([
    ["loading", { status: "pending", count: undefined }],
    ["failed", { status: "error", count: undefined }],
    ["empty", ready(0)],
    ["full", ready(4)],
  ])("US-QS-18 Q-39 · P-10 a %s list still has its tile Behandlungen", (_state, treatments) => {
    const tiles = renderTiles(treatments);
    expect(tiles.getByRole("link", { name: /Behandlungen$/ }).getAttribute("href")).toBe(
      "/today/treatments",
    );
  });
});

describe("US-QS-18 FX-41.3 every tile is a link to the page of its list", () => {
  it("US-QS-18 the tiles lead to /today/treatments, /today/watering and /today/hints, pushed in the stack of Heute", () => {
    const tiles = renderTiles(ready(2));
    const href = (name: string) => tiles.getByRole("link", { name }).getAttribute("href");
    expect(href("2 Behandlungen")).toBe("/today/treatments");
    expect(href("0 Gießen")).toBe("/today/watering");
    expect(href("1 Fehlt noch")).toBe("/today/hints");
  });

  it("US-QS-18 a tile has an id of its own, so the focus returns to it when the page closes", () => {
    const tiles = renderTiles(ready(2));
    expect(tiles.getByRole("link", { name: "2 Behandlungen" }).id).toBe("today-treatments-tile");
  });
});
