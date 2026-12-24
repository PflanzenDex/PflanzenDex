// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import type { Replenishment } from "@pflanzendex/core";
import { FeaturesProvider } from "@/shared/data";
import { Nachschub } from "./parts/nachschub/nachschub";
import { RESTOCK_KEY } from "./parts/nachschub/restock-memory";
import { WishlistPageSkeleton } from "./wishlist-page.skeleton";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

/** The row of action blocks of the restock card, the last part of the first card. */
const actionBlocks = (features?: Record<string, boolean>) => {
  const { container } = render(
    <FeaturesProvider features={features}>
      <WishlistPageSkeleton label="Lädt" />
    </FeaturesProvider>,
  );
  const card = container.querySelector("div.rounded-card") as HTMLElement;
  const row = card.querySelector(":scope > div > div:last-child") as HTMLElement;
  return [...row.children].map((block) => (block.getAttribute("class") ?? "").split(/\s+/));
};

describe("US-WUN-02 · #3139 the loading picture of the restock card has the actions of the loaded one", () => {
  it("US-WUN-02 #3139 its actions stand in one row at 360 px, as the loaded card's do, not one under the other", () => {
    const blocks = actionBlocks();
    expect(blocks).toHaveLength(2);
    for (const classes of blocks) expect(classes).not.toContain("w-full");
    expect(blocks[0]).toContain("grow");
  });

  it("US-WUN-02 #3139 with the function 'discover' off it draws the one action the loaded card has", () => {
    const blocks = actionBlocks({ discover: false });
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toContain("grow");
  });
});

const zone = (zoneNumber: number, open: number) => ({
  zoneId: `z${zoneNumber}`,
  zoneNumber,
  name: `Zone ${zoneNumber}`,
  open,
  text: `Zone ${zoneNumber} braucht Nachschub.`,
});
const replenishment = (zones: ReturnType<typeof zone>[]): Replenishment => ({
  buffer: 2,
  zones,
  discoverZone: null,
  actions: { discover: false, suggestions: false },
  nextAction: null,
});

/** The loaded page shows its restock card once, then the keeper comes back: the loading picture draws. */
const pictureAfterLoad = (zones: ReturnType<typeof zone>[]) => {
  render(
    <MemoryRouter>
      <Nachschub replenishment={replenishment(zones)} />
    </MemoryRouter>,
  );
  cleanup();
  return picture();
};
const picture = () => render(<WishlistPageSkeleton label="Lädt" />).container;

/** The parts of the card's column between its title and its actions: the lines of the loading picture. */
const lineParts = (container: HTMLElement) => {
  const column = container.querySelector("div.rounded-card > div") as HTMLElement;
  return [...column.children].slice(1, -1) as HTMLElement[];
};
/** The text a line reserves its height with; it is never visible (P-08: no stale number). */
const reserved = (part: HTMLElement) => part.querySelector("p") as HTMLElement;
const sections = (container: HTMLElement) =>
  container.querySelector("[role=status] > div")?.children.length;

describe("US-WUN-02 · #3139 the loading picture has as many lines as the card had when it was last loaded", () => {
  it("US-WUN-02 #3139 one short zone: one line, as tall as the real text, and no number is visible", () => {
    const container = pictureAfterLoad([zone(4, 1)]);
    const parts = lineParts(container);
    expect(parts).toHaveLength(1);
    const text = reserved(parts[0] as HTMLElement);
    expect(text.textContent).toBe("Für Zone 4 ist nur 1 Wunsch da.");
    // visibility: hidden keeps the text's room and draws nothing, also in forced colors.
    expect(text.className.split(/\s+/)).toContain("invisible");
    const bar = parts[0]?.querySelector(".animate-pulse") as HTMLElement;
    expect(bar.className.split(/\s+/)).toContain("absolute");
    expect(parts[0]?.className.split(/\s+/)).toContain("relative");
    expect(container.querySelector("div.rounded-card")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("US-WUN-02 #3139 two groups of zones: two lines, the emptiest first, each with its own bar", () => {
    const parts = lineParts(pictureAfterLoad([zone(2, 1), zone(4, 0)]));
    expect(parts.map((p) => reserved(p).textContent)).toEqual([
      "Für Zone 4 ist noch kein Wunsch da.",
      "Für Zone 2 ist nur 1 Wunsch da.",
    ]);
    for (const part of parts) expect(part.querySelector(".animate-pulse")).not.toBeNull();
  });

  it("US-WUN-02 #3139 without a shortage there is no restock card, so the picture draws none", () => {
    const container = pictureAfterLoad([]);
    expect(sections(container)).toBe(1);
    expect(container.querySelector("[data-skeleton-line]")).toBeNull();
  });

  it("US-WUN-02 #3139 a device that remembers nothing draws the card with two lines, as before", () => {
    const container = picture();
    expect(sections(container)).toBe(2);
    expect(container.querySelectorAll("[data-skeleton-line]")).toHaveLength(3);
  });

  it.each(["{not json", '{"lines":1}', "[1,2]", "null"])(
    "US-WUN-02 #3139 a broken stored value (%s) draws the card as on a device that remembers nothing",
    (value) => {
      window.localStorage.setItem(RESTOCK_KEY, value);
      const container = picture();
      expect(sections(container)).toBe(2);
      expect(container.querySelectorAll("[data-skeleton-line]")).toHaveLength(3);
    },
  );
});
