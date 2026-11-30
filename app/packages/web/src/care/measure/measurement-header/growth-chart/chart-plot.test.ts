import type { MeasurementRow } from "@pflanzendex/core";
import { describe, expect, it } from "vitest";
import { plotOf } from "./chart-plot";

const m = (date: string, value: number, id = `${date}-${value}`): MeasurementRow => ({
  id,
  specimenId: "e1",
  date,
  value,
  quality: "healthy",
  note: null,
  ratedBy: "keeper",
  photo: null,
});

/** The plot of readings that make one (the tests that need it fail with a clear message, not with a null). */
function plotFor(rows: MeasurementRow[]) {
  const plot = plotOf(rows);
  if (!plot) throw new Error("the readings make no plot");
  return plot;
}

describe("US-QS-15 SG-CHART-01 the plot of the growth chart", () => {
  it("US-QS-15 SG-CHART-01 fewer than two readings make no plot", () => {
    expect(plotOf([])).toBeNull();
    expect(plotOf([m("2026-01-01", 10)])).toBeNull();
  });

  it("US-QS-15 SG-CHART-01 the readings are in date order, the first and last date and the newest reading follow", () => {
    const plot = plotFor([m("2026-01-21", 12), m("2026-01-01", 10), m("2026-01-11", 11)]);
    expect(plot.points.map((p) => p.date)).toEqual(["2026-01-01", "2026-01-11", "2026-01-21"]);
    expect([plot.first.date, plot.last.date]).toEqual(["2026-01-01", "2026-01-21"]);
    expect([plot.low, plot.high]).toEqual([10, 12]);
  });

  it("US-QS-15 SG-CHART-01 time runs from the left end to the right end by the calendar days", () => {
    const plot = plotFor([m("2026-01-01", 10), m("2026-01-11", 11), m("2026-01-21", 12)]);
    expect(plot.points.map((p) => plot.x(p))).toEqual([0, 0.5, 1]);
  });

  it("US-QS-15 SG-CHART-01 the value axis starts at zero: zero is the foot, the highest reading the head", () => {
    const plot = plotFor([m("2026-01-01", 29), m("2026-02-23", 31)]);
    const [low, high] = plot.points.map((p) => plot.y(p));
    expect(low).toBeCloseTo(2 / 31, 10);
    expect(high).toBe(0);
    // Half of the highest value sits half way down: no stretch from the lowest reading.
    const half = plotFor([m("2026-01-01", 5), m("2026-01-02", 10)]);
    expect(half.points.map((p) => half.y(p))).toEqual([0.5, 0]);
  });

  it("US-QS-15 SG-CHART-01 readings of zero sit on the foot, with nothing to divide by", () => {
    const plot = plotFor([m("2026-01-01", 0), m("2026-01-02", 0)]);
    expect(plot.points.map((p) => plot.y(p))).toEqual([1, 1]);
  });

  it("US-QS-15 SG-CHART-01 readings of one day sit in the middle, the newest of that day (first row from the server) is the last", () => {
    const plot = plotFor([m("2026-01-01", 22, "later"), m("2026-01-01", 20, "earlier")]);
    expect(plot.points.map((p) => plot.x(p))).toEqual([0.5, 0.5]);
    expect(plot.last.id).toBe("later");
    expect(plot.first.id).toBe("earlier");
  });
});
