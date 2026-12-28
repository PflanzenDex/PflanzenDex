// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import type { SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { EMPTY_DISTRIBUTION } from "../../../insights/distribution-test-helpers";
import { PlantsScreen } from "../../plants-screen";
import { pagesOf, summaryOf } from "../../../specimens/tests/plants-test-helpers";
import type { PlantSlots } from "../layer-ids";
import table from "../plant-layers.de.json";
import { factRows } from "@/shared/testing/fact-rows";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
afterEach(cleanup);

const card = (extra: Partial<SpecimenCard> = {}): SpecimenCard => ({
  id: "e1",
  name: "Aloe",
  speciesId: "a1",
  marker: null,
  speciesName: "Aloe vera",
  status: "plant",
  location: "Regal Süd",
  lightZone: "Zone 3",
  lightZoneSource: "location",
  lightNeedUnknown: false,
  caughtAt: "2026-09-01",
  photo: null,
  lastMeasurement: { date: "2026-10-01", value: 12.5, quality: "healthy", note: null },
  treatment: null,
  provenance: null,
  moreTreatments: 0,
  ...extra,
});

/** A part that is still loading for good: it suspends, as a lazy chunk on its way does (US-QS-14). */
function Pending(): ReactNode {
  throw new Promise<never>(() => undefined);
}

function show(slots: PlantSlots) {
  const screenOf = (plantId?: string) => (
    <LayerHost>
      <PlantsScreen
        cards={[card()]}
        plants={pagesOf([card()])}
        summary={summaryOf([card()])}
        distribution={EMPTY_DISTRIBUTION.distribution}
        archived={[]}
        photoAccess={{ api: "http://api", token: async () => "tok" }}
        onSpeciesChoose={vi.fn()}
        onManage={vi.fn()}
        onRestore={vi.fn()}
        onArchivedCatchDate={vi.fn()}
        embedded
        slots={slots}
        {...(plantId ? { plantId } : {})}
      />
    </LayerHost>
  );
  function PlantRoute() {
    return screenOf(useParams()["pageId"]);
  }
  return render(
    <MemoryRouter
      initialEntries={["/collection?view=plants", "/collection/plant/e1"]}
      initialIndex={1}
    >
      <Routes>
        <Route path="/collection" element={screenOf()} />
        <Route path="/collection/plant/:pageId" element={<PlantRoute />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("US-QS-32 the growth slot shows the fallback of its loaded height while its chunk loads (issue 2318)", () => {
  it("US-QS-32 the page draws the growth fallback with its loading label while the part loads", async () => {
    setViewportWidth(360);
    show({
      growth: () => <Pending />,
      growthFallback: (label) => <p data-testid="growth-fallback">{label}</p>,
    });
    expect((await screen.findByTestId("growth-fallback")).textContent).toBe(table["slot.loading"]);
  });

  it("US-QS-23 the growth fallback gets the plant's card, so it can reserve the height of that plant's state (issue 2384)", async () => {
    setViewportWidth(360);
    show({
      growth: () => <Pending />,
      growthFallback: (label, plant) => (
        <p data-testid="growth-fallback">{`${label}|${plant.name}|${plant.lastMeasurement === null}`}</p>
      ),
    });
    expect((await screen.findByTestId("growth-fallback")).textContent).toBe(
      `${table["slot.loading"]}|Aloe|false`,
    );
  });

  it("US-QS-32 without a growth fallback the page keeps its one-line shape for the growth part", async () => {
    setViewportWidth(360);
    show({ growth: () => <Pending /> });
    const status = await screen.findByRole("status");
    expect(status.querySelectorAll(".animate-pulse")).toHaveLength(1);
    expect(screen.queryByTestId("growth-fallback")).toBeNull();
  });
});

describe("US-QS-14 · DS-52 the care slot shows the shape of its part while its chunk loads (#1646)", () => {
  it("US-QS-14 the tab 'Pflege' draws the care fallback of the app, with the plant's card", async () => {
    setViewportWidth(360);
    show({
      care: () => <Pending />,
      careFallback: (label, plant) => (
        <p data-testid="care-fallback">{`${label}|${plant.status}`}</p>
      ),
    });
    await userEvent.click(await screen.findByRole("tab", { name: "Pflege" }));
    expect((await screen.findByTestId("care-fallback")).textContent).toBe(
      `${table["slot.loading"]}|plant`,
    );
  });
});

describe("US-QS-15 · SG-FEED-05 the water slot gets the place of its result under the quick actions (issues 2462, 2536)", () => {
  it("US-QS-15 · issue 2536 the slot's context holds the place under the row of the quick actions for a refusal", async () => {
    setViewportWidth(360);
    show({
      water: (_card, ctx) => (
        <>
          <button type="button">Gießen</button>
          {ctx.resultHost && createPortal(<p>Abgelehnt</p>, ctx.resultHost)}
        </>
      ),
    });
    const result = await screen.findByText("Abgelehnt");
    const row = screen.getByRole("group", { name: "Schnellaktionen" });
    const host = result.parentElement as HTMLElement;
    // Directly below the row at the top of the page: the focus stays on the button, so nothing moves.
    expect(row.nextElementSibling).toBe(host);
    expect(row.querySelector("p")).toBeNull();
    // The facts of the overview stay as they are.
    expect(factRows()).toContainEqual(["Art", "Aloe vera"]);
    expect(factRows()).toContainEqual(["Status", "Pflanze"]);
  });
});

describe("US-QS-32 · US-MON-05 the water slot gets the place in 'Überblick' for 'Zuletzt gegossen' (issue 3110)", () => {
  it("US-MON-05 · US-QS-32 the label stands in that place from the first paint, while the part of 'Gießen' still loads (issue 3124)", async () => {
    setViewportWidth(360);
    show({ water: () => <Pending /> });
    const line = await screen.findByText(table["slot.lastWatered"], { selector: "p" });
    const host = line.parentElement as HTMLElement;
    expect((host.parentElement as HTMLElement).textContent).toContain("12,5\u00a0cm");
    expect(screen.getByRole("button", { name: "Gießen" }).getAttribute("aria-busy")).toBe("true");
    await userEvent.click(screen.getByRole("tab", { name: "Verlauf" }));
    expect(screen.queryByText(table["slot.lastWatered"])).toBeNull();
  });

  it("US-QS-32 · US-MON-05 the line stands beside the photo under the last measurement, on no other tab, and again after the way back", async () => {
    setViewportWidth(360);
    show({
      water: (_card, ctx) => (
        <>
          <button type="button">Gießen</button>
          {ctx.lastHost && createPortal(<p>Zuletzt gegossen: heute</p>, ctx.lastHost)}
        </>
      ),
    });
    const host = (await screen.findByText("Zuletzt gegossen: heute")).parentElement as HTMLElement;
    const column = host.parentElement as HTMLElement;
    expect(column.lastElementChild).toBe(host);
    expect(column.textContent).toContain("12,5\u00a0cm");
    expect(screen.getByRole("tabpanel").contains(host)).toBe(true);
    // Nothing is drawn into the gap between the quick actions and the tabs.
    const row = screen.getByRole("group", { name: "Schnellaktionen" });
    expect(row.nextElementSibling?.childElementCount).toBe(0);
    await userEvent.click(screen.getByRole("tab", { name: "Verlauf" }));
    expect(screen.queryByText("Zuletzt gegossen: heute")).toBeNull();
    await userEvent.click(screen.getByRole("tab", { name: "Überblick" }));
    expect(await screen.findByText("Zuletzt gegossen: heute")).toBeTruthy();
  });
});
