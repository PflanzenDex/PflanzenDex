// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Distribution, SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  expectTitleInBar,
  renderInTopBar,
} from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot.test-helpers";
import { pagesOf, summaryOf } from "../specimens/tests/plants-test-helpers";
import { PlantsScreen } from "./plants-screen";

afterEach(cleanup);

const distribution = { zones: [], thinnest: [], hint: null } as unknown as Distribution;

describe("US-QS-32 · SG-HEAD-01 the plants screen on its own puts its title into the top bar", () => {
  it('US-QS-32 below lg without a host the title "Sammlung" is the one h1, in the bar, and no brand is shown', () => {
    renderInTopBar(
      <PlantsScreen
        cards={[]}
        plants={pagesOf([])}
        summary={summaryOf([])}
        distribution={distribution}
        archived={[]}
        photoAccess={{ api: "http://api", token: async () => "tok" }}
        onSpeciesChoose={vi.fn()}
        onManage={vi.fn()}
        onRestore={vi.fn()}
        onArchivedCatchDate={vi.fn()}
      />,
    );
    expectTitleInBar("Sammlung");
  });
});

const plant: SpecimenCard = {
  id: "e1",
  name: "Aloe",
  speciesId: "a1",
  marker: null,
  speciesName: "Aloe vera",
  status: "plant",
  location: null,
  lightZone: null,
  lightZoneSource: null,
  lightNeedUnknown: false,
  caughtAt: "2026-09-01",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  provenance: null,
  moreTreatments: 0,
};

const screenOf = (
  cards: SpecimenCard[],
  extra: Partial<Parameters<typeof PlantsScreen>[0]> = {},
) => (
  <PlantsScreen
    cards={cards}
    plants={pagesOf(cards)}
    summary={summaryOf(cards)}
    distribution={distribution}
    archived={[]}
    photoAccess={{ api: "http://api", token: async () => "tok" }}
    onSpeciesChoose={vi.fn()}
    onManage={vi.fn()}
    onRestore={vi.fn()}
    onArchivedCatchDate={vi.fn()}
    {...extra}
  />
);
const barOf = () => document.querySelector<HTMLElement>("[data-app-bar-slot]") as HTMLElement;

describe("US-QS-32 · SG-HEAD-05 the add action of the plants is the '+' of the bar", () => {
  it("US-QS-32 · SG-HEAD-05 the bar holds the '+' named 'Pflanze anlegen' and the content holds no such button", () => {
    renderInTopBar(screenOf([plant]));
    expect(within(barOf()).getByRole("button", { name: "Pflanze anlegen" })).toBeTruthy();
    const content = within(screen.getByRole("main"));
    expect(content.queryByRole("button", { name: "Pflanze anlegen" })).toBeNull();
    expect(content.queryByText("Pflanze anlegen")).toBeNull();
  });

  it("US-QS-32 · SG-HEAD-05 the '+' starts the way to a new plant, and a key press does as well", async () => {
    const onSpeciesChoose = vi.fn();
    renderInTopBar(screenOf([plant], { onSpeciesChoose }));
    const plus = within(barOf()).getByRole("button", { name: "Pflanze anlegen" });
    await userEvent.click(plus);
    plus.focus();
    await userEvent.keyboard("{Enter}");
    expect(onSpeciesChoose).toHaveBeenCalledTimes(2);
  });

  it("US-QS-32 · SG-HEAD-05 · SG-STATE-01 without a plant the empty state carries the one action, so the bar shows no '+'", () => {
    renderInTopBar(screenOf([]));
    expect(within(barOf()).queryByRole("button", { name: "Pflanze anlegen" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Art wählen" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Pflanze anlegen" })).toBeNull();
  });

  it("US-QS-32 · SG-HEAD-05 shown in the Sammlung the screen gives the '+' to the bar of the destination and takes it back when it goes", () => {
    const report = vi.fn();
    const { unmount } = render(
      <MemoryRouter>{screenOf([plant], { embedded: true, onBarActions: report })}</MemoryRouter>,
    );
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]?.[0]).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Pflanze anlegen" })).toBeNull();
    unmount();
    expect(report).toHaveBeenLastCalledWith(null);
  });

  it("US-QS-32 · SG-HEAD-05 a screen shown in the Sammlung that loses its last plant takes the '+' back", () => {
    const report = vi.fn();
    const view = (cards: SpecimenCard[]) => (
      <MemoryRouter>{screenOf(cards, { embedded: true, onBarActions: report })}</MemoryRouter>
    );
    const { rerender } = render(view([plant]));
    rerender(view([]));
    expect(report).toHaveBeenLastCalledWith(null, "empty");
  });
});
