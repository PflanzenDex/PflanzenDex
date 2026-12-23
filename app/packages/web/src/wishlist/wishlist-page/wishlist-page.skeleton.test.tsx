// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FeaturesProvider } from "@/shared/data";
import { WishlistPageSkeleton } from "./wishlist-page.skeleton";

afterEach(cleanup);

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
