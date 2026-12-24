// @vitest-environment jsdom
import { composeStories } from "@storybook/react-vite";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { prepareStories } from "../../harness/story-test-helpers";
import { unmountStoryRuns } from "../../../../shared/testing/story-teardown/story-teardown";
import * as stories from "./sammlung.stories";

prepareStories();
const { PlantsPhone, SpeciesDesktopDark, WishlistPhone, PlantsEmpty } = composeStories(stories);

describe("US-QS-14 · page story Sammlung", () => {
  afterEach(unmountStoryRuns);

  it("US-QS-19 · the plants mode shows the tiles with their data and no loading state", async () => {
    await PlantsPhone.run();
    expect(
      (
        await screen.findAllByRole("link", {
          name: /^(Aloe|Monstera|Bogenhanf)(\s|$)/,
        })
      ).length,
    ).toBe(3);
    expect(screen.getAllByText("Aloe").length).toBeGreaterThan(0);
    expect(screen.queryByText(/wird geladen|Lädt/)).toBeNull();
  });

  it("US-QS-14 · the species mode shows the caught species of the Arten", async () => {
    await SpeciesDesktopDark.run();
    expect(await screen.findByText("Dracaena trifasciata")).toBeTruthy();
    // The count comes from its own request, which can arrive after the species list (issue 1697).
    expect(await screen.findByRole("heading", { name: /^Alle\s·\s3\sArten$/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /– Fortschritt$/ })).toBeTruthy();
  });

  it("US-QS-14 · the wishlist mode shows the open wishes in order", async () => {
    await WishlistPhone.run();
    // The German name leads and the scientific name is italic on the meta line (US-QS-32, SG-TYPE-08).
    expect(await screen.findByText(/Zebra-Haworthie$/)).toBeTruthy();
    expect(screen.getByText("Haworthia fasciata").tagName).toBe("I");
    // The rank is no part of the title any more: the wish page says "Rang n von N" (F-0161, F-0163).
    expect(screen.queryByText(/^\d+\. /)).toBeNull();
  });

  it("US-QS-14 · a new account sees no plant cards", async () => {
    await PlantsEmpty.run();
    expect(await screen.findByRole("button", { name: "Pflanzen" })).toBeTruthy();
    expect(screen.queryByText("Aloe")).toBeNull();
  });

  it("US-QS-26 · FX-41.2 a tile of the plants opens its plant as a page with the plant's data, the way the install sheet's screenshot opens it", async () => {
    await PlantsPhone.run();
    await userEvent.click(await screen.findByRole("link", { name: /^Aloe\b/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Aloe" })).toBeTruthy();
    expect(await screen.findByText(/Letzte Messung: 24 cm/)).toBeTruthy();
    // US-MON-05 (issue 3124): the line stands on the page from its opening, here with no watering on record.
    expect(
      await screen.findByText("Zuletzt gegossen: unbekannt", {}, { timeout: 5_000 }),
    ).toBeTruthy();
    expect(screen.queryByText(/Nicht vorhanden/)).toBeNull();
  });
});
