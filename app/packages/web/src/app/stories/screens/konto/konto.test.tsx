// @vitest-environment jsdom
import { composeStories } from "@storybook/react-vite";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { prepareStories } from "../../harness/story-test-helpers";
import { unmountStoryRuns } from "../../../../shared/testing/story-teardown/story-teardown";
import * as stories from "./konto.stories";

prepareStories();
const { Phone, PhoneRoles, DesktopDark } = composeStories(stories);

describe("US-QS-17 · page story Konto", () => {
  afterEach(unmountStoryRuns);

  it("US-QS-17 · the story shows the index with profile row and values from fixture data and no loading state", async () => {
    await Phone.run();
    expect((await screen.findAllByText("mara.beispiel@example.org")).length).toBeGreaterThan(0);
    // The profile row names the keeper and the e-mail; the row Einstellungen shows the time zone (issue 2053).
    expect(await screen.findByText("Europe/Berlin")).toBeTruthy();
    expect(screen.queryByText(/wird geladen/)).toBeNull();
  });

  it("US-QS-32 · issue 2800 · SG-STATE-03 the story with failed summaries shows the rows without a value, a dash or a retry line, and they still open their pages", async () => {
    await Phone.run();
    await screen.findByText("Europe/Berlin");
    const index = screen.getByRole("navigation", { name: "Abschnitte von Konto" });
    await waitFor(() => {
      for (const name of [/^Erfolge und Rückblick/, /^KI-Clients/]) {
        const row = within(index).getByRole("link", { name });
        // The row's text is its title alone: no value, no "Nicht geladen", no dash (P-08).
        expect(row.textContent?.replace(/\u00a0/g, " ").trim()).toMatch(
          /^(Erfolge und Rückblick|KI-Clients)$/,
        );
      }
    });
    expect(index.textContent).not.toContain("Nicht geladen");
    expect(within(index).queryByRole("button", { name: /Erneut versuchen/ })).toBeNull();
  });

  it("US-QS-32 · the story of an account with both roles shows the rows Prüfliste and Betreiber, the plain story neither (SG-NAV-01)", async () => {
    await PhoneRoles.run();
    const group = await screen.findByRole("region", { name: "Verwaltung" });
    // Every row shows its real value, none the failed-load state (P-10): 4 achievements, one connected AI client.
    expect(await screen.findByText("Europe/Berlin")).toBeTruthy();
    const index = screen.getByRole("navigation", { name: "Abschnitte von Konto" });
    await waitFor(() => {
      expect(within(index).getByRole("link", { name: /^Erfolge/ }).textContent).toContain("4");
      expect(within(index).getByRole("link", { name: /^KI-Clients/ }).textContent).toContain("1");
    });
    expect(index.textContent).not.toContain("Nicht geladen");
    expect(within(index).queryByRole("button", { name: /Erneut versuchen/ })).toBeNull();
    expect(Array.from(group.querySelectorAll("a"), (a) => a.textContent)).toEqual([
      "Prüfliste",
      "Betreiber",
    ]);
    await unmountStoryRuns();
    await Phone.run();
    await screen.findByText("Europe/Berlin");
    expect(screen.queryByRole("link", { name: "Prüfliste" })).toBeNull();
  });

  it("US-QS-17 · the desktop dark story renders the same screen", async () => {
    await DesktopDark.run();
    expect(await screen.findByRole("heading", { level: 1, name: "Konto" })).toBeTruthy();
  });
});
