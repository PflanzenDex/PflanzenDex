// @vitest-environment jsdom
import { composeStories } from "@storybook/react-vite";
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { prepareStories } from "../../harness/story-test-helpers";
import { unmountStoryRuns } from "../../../../shared/testing/story-teardown/story-teardown";
import * as stories from "./heute.stories";

prepareStories();
const {
  Phone,
  NothingDue,
  PhaseFirst,
  NoPlant,
  LockedFunctions,
  TreatmentsPhone,
  WateringPhone,
  HintsPhone,
} = composeStories(stories);

describe("US-QS-14 · page story Heute", () => {
  afterEach(unmountStoryRuns);

  it("US-QS-18 · US-QS-14 the story shows the most urgent item, the summary and the tiles of the categories", async () => {
    await Phone.run();
    expect(await screen.findByText(/^Stand: /)).toBeTruthy();
    expect(screen.queryByText("3 Dinge stehen an.")).toBeNull();
    expect((await screen.findAllByText(/Läuse/)).length).toBeGreaterThan(0);
    expect(await screen.findByRole("link", { name: /Fehlt noch$/ })).toBeTruthy();
    expect(screen.queryByText(/wird geladen/)).toBeNull();
  });

  it("US-QS-18 Q-39 the story with a treatment first has the amber row, the Behandlungen tile once and further tasks inline", async () => {
    await Phone.run();
    const tile = await screen.findByRole("link", { name: /^2 Behandlungen$/ });
    expect(screen.getAllByRole("link", { name: /Behandlungen/ })).toEqual([tile]);
    const row = screen.getByRole("link", { name: /Läuse/ });
    expect(row.className).toContain("bg-warning");
    expect(row.getAttribute("href")).toBe(tile.getAttribute("href"));
    expect(screen.getByRole("link", { name: /Efeu/ })).toBeTruthy();
    // On a phone the further tasks are one scrolling list: the last one is in it, and no page is turned (US-QS-32).
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(screen.getAllByText(/Zeder/).length).toBeGreaterThan(0);
  });

  it("US-QS-18 the story with another item first shows the Behandlungen tile once", async () => {
    await PhaseFirst.run();
    expect(await screen.findByRole("link", { name: /^2 Behandlungen$/ })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /Behandlungen/ })).toHaveLength(1);
  });

  it("US-QS-14 · the empty story says that nothing is due and offers the collection", async () => {
    await NothingDue.run();
    expect(await screen.findByText("Heute steht nichts an")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Zur Sammlung" }).length).toBeGreaterThan(0);
  });

  it("US-QS-32 · F-0335 the story without a plant has the one title, the missing plant, the reason and one filled action, and no tile", async () => {
    await NoPlant.run();
    expect(await screen.findByRole("heading", { level: 1, name: "Heute" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Noch keine Pflanze" })).toBeTruthy();
    expect(screen.getByText("Aufgaben gibt es erst mit einer Pflanze.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Pflanze anlegen" })).toHaveLength(1);
    expect(screen.queryByText(/Fehlt noch|Behandlungen|steht nichts an/)).toBeNull();
  });

  it("US-QS-32 · F-0031 the story of the locked functions has one flat row per function, each with its condition as a sentence and the chevron", async () => {
    await LockedFunctions.run();
    expect(await screen.findByRole("link", { name: /Tauschbörse/ })).toBeTruthy();
    const rows = screen
      .getAllByRole("link")
      .filter((l) => l.getAttribute("href")?.startsWith("/unlock/"));
    expect(rows).toHaveLength(3);
    expect(screen.getByText(/^Braucht noch 3.Pflanzen\.$/)).toBeTruthy();
    expect(screen.getByText(/^Braucht noch 4.Pflanzen oder 28.Tage\.$/)).toBeTruthy();
    expect(screen.getByText("Braucht noch deine erste Pflanze.")).toBeTruthy();
    expect(screen.queryByText(/Jetzt freischalten/)).toBeNull();
  });

  it("US-QS-18 · DS-58 the story of the page Behandlungen has the title in the bar, the chevron to Heute and the open list", async () => {
    await TreatmentsPhone.run();
    expect(await screen.findByRole("heading", { level: 1, name: "Behandlungen" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zurück zu Heute" })).toBeTruthy();
    expect((await screen.findAllByText(/Läuse/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("heading", { level: 1, name: "Heute" })).toBeNull();
  });

  it("US-MON-05 WL-1 WL-3 · US-QS-18 the story of the page Gießen groups the plants and gives each row one button", async () => {
    await WateringPhone.run();
    expect(await screen.findByRole("heading", { level: 1, name: "Gießen" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Gießen eintragen bei Aloe" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /^Überfällig/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /^Später/ })).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("US-QS-18 the story of the page Fehlt noch lists the hints under the title of the page", async () => {
    await HintsPhone.run();
    expect(await screen.findByRole("heading", { level: 1, name: "Fehlt noch" })).toBeTruthy();
    expect((await screen.findAllByText(/Bogenhanf/)).length).toBeGreaterThan(0);
  });
});
