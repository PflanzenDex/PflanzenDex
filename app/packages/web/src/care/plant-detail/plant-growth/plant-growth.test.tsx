// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { GrowthTrend, MeasurementView } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient, type Response as ApiResponse } from "@/shared/data";
import { PlantGrowth } from "./plant-growth";
import { PlantGrowthSkeleton } from "./plant-growth.skeleton";

// The trend of the overview is loaded through the measure view of the specimen (US-QS-23, US-QS-32).
const answer = vi.hoisted(() => ({
  load: (): Promise<unknown> => new Promise(() => undefined),
}));
vi.mock("../../shared/api/measurements-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/api/measurements-api")>()),
  loadMeasurementView: () => answer.load(),
}));

afterEach(cleanup);

const token = async () => "tok";
const never = () => new Promise<never>(() => undefined);
const loadedWith =
  (growth: GrowthTrend): (() => Promise<ApiResponse<MeasurementView>>) =>
  async () => ({ ok: true, value: { growth } as unknown as MeasurementView });

function renderGrowth() {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <PlantGrowth api="http://api.test" token={token} specimenId="specimen-1" />
    </QueryClientProvider>,
  );
}

const frameOf = (container: HTMLElement) => container.firstElementChild as HTMLElement;

/** The frame holds one line of room and no hidden copy of a reading that would take height (SG-SHAPE-09, DS-54). */
function expectOneLineFrame(frame: HTMLElement) {
  // It centres what it holds, so it stands in the middle of the room the growth link gives it.
  expect(frame.className.split(" ")).toEqual(
    expect.arrayContaining(["min-h-5", "flex-col", "justify-center"]),
  );
  expect(frame.querySelectorAll('[aria-hidden="true"].invisible')).toHaveLength(0);
}

describe("US-QS-32 · SG-SHAPE-09 the growth line takes the height of its reading (issue 3069)", () => {
  it("US-QS-32 while the trend loads, the frame holds one text line and no status yet", () => {
    answer.load = never;
    const { container } = renderGrowth();
    expectOneLineFrame(frameOf(container));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("US-QS-32 exactly one status while the trend loads, after the delay", async () => {
    answer.load = never;
    renderGrowth();
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Trend wird geladen …");
  });

  it("US-QS-32 · Q-34 an unknown growth reads 'Wachstum: unbekannt' and the one reason line, with no trend line, no dot and no reserved line", async () => {
    answer.load = loadedWith({ count: 2, ratePerYear: null, trend: null, signal: null });
    const { container } = renderGrowth();
    expect(await screen.findByText("Wachstum: unbekannt")).toBeTruthy();
    expect(screen.getByText("ab 90 Tagen zwischen zwei Messungen")).toBeTruthy();
    expect(screen.queryByText(/Trend/)).toBeNull();
    const frame = frameOf(container);
    expectOneLineFrame(frame);
    expect(frame.querySelectorAll("p")).toHaveLength(1);
    expect(frame.textContent).toBe("Wachstum: unbekanntab 90 Tagen zwischen zwei Messungen");
  });

  it("US-QS-32 · Q-34 the success signal has no text: a faster, healthy trend reads like a faster one without the signal", async () => {
    answer.load = loadedWith({ count: 3, ratePerYear: 13.8, trend: "faster", signal: "success" });
    const { container } = renderGrowth();
    expect(await screen.findByText("Trend: schneller als dein bisheriger Schnitt")).toBeTruthy();
    expect(container.textContent).not.toMatch(/Erfolgssignal/);
  });

  it("US-QS-32 · Q-34 an unknown growth with an etiolated last measurement reads growth, reason and the etiolation text alone", async () => {
    answer.load = loadedWith({ count: 1, ratePerYear: null, trend: null, signal: "etiolated" });
    renderGrowth();
    expect(await screen.findByText("Wachstum: unbekannt")).toBeTruthy();
    expect(screen.getByText("ab 90 Tagen zwischen zwei Messungen")).toBeTruthy();
    expect(screen.getByText(/^Wuchs vergeilt\/dünn/)).toBeTruthy();
    expect(screen.queryByText(/Trend:/)).toBeNull();
  });

  it("US-QS-32 a loaded trend stands once, with no hidden copy of it", async () => {
    answer.load = loadedWith({ count: 4, ratePerYear: 20, trend: "stable", signal: null });
    const { container } = renderGrowth();
    expect(await screen.findByText("Trend: stabil")).toBeTruthy();
    expect(screen.getAllByText(/Trend: stabil/)).toHaveLength(1);
    expect(screen.getByText("Wachstum: 20 cm/Jahr")).toBeTruthy();
    expectOneLineFrame(frameOf(container));
  });

  it("US-QS-32 the chunk fallback holds the same one line and shows one status after the delay", async () => {
    const fallback = render(<PlantGrowthSkeleton label="Lädt …" />);
    expectOneLineFrame(frameOf(fallback.container));
    expect(screen.queryByRole("status")).toBeNull();
    const status = await screen.findByRole("status");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(status.textContent).toContain("Lädt …");
    expectOneLineFrame(status.lastElementChild as HTMLElement);
    // The status hands the height of its host on to the frame.
    expect(status.className.split(" ")).toContain("grid");
  });
});
