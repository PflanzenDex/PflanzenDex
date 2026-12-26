// @vitest-environment jsdom
import { composeStories } from "@storybook/react-vite";
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { prepareStories } from "../../harness/story-test-helpers";
import { unmountStoryRuns } from "../../../../shared/testing/story-teardown/story-teardown";
import * as stories from "./entdecken.stories";

prepareStories();
const { SuggestionsPhone, CatalogDesktopDark, AllDecided } = composeStories(stories);

describe("US-QS-14 · page story Entdecken", () => {
  afterEach(unmountStoryRuns);

  it("US-QS-14 · the suggestions mode shows the first card of the stack", async () => {
    await SuggestionsPhone.run();
    expect(await screen.findByRole("article")).toBeTruthy();
    // The next card underneath repeats the heading, hidden from assistive tech (US-ENT-01): only the front card counts. Its
    // "Mehr" button names the card (US-QS-15, issue 2421).
    expect(screen.getByRole("button", { name: /^Mehr: / })).toBeTruthy();
  });

  it("US-QS-14 · the catalog mode lists the species of the search", async () => {
    await CatalogDesktopDark.run();
    expect(await screen.findByText(/Ochsenzunge/)).toBeTruthy();
  });

  it("US-QS-14 · a stack without a card says so and offers the next step", async () => {
    await AllDecided.run();
    expect(await screen.findByText("Du hast alle Vorschläge entschieden.")).toBeTruthy();
  });
});
