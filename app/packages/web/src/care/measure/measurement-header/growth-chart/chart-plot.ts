import type { MeasurementRow } from "@pflanzendex/core";

/** Height of the plot in rem: it grows with the text size, so the labels beside it never crowd each other (WCAG 1.4.4). */
export const PLOT_REM = 7;

const DAY = 86_400_000;

const time = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** The readings of a specimen placed in the plot of the growth chart (SG-CHART-01). */
export interface Plot {
  /** The readings in date order: the newest is the last. */
  points: readonly MeasurementRow[];
  first: MeasurementRow;
  last: MeasurementRow;
  /** The lowest and the highest reading: the range the chart names in text. */
  low: number;
  high: number;
  /** Share (0 to 1) of the way from the first date (left end) to the last date (right end). */
  x: (point: MeasurementRow) => number;
  /** Share (0 to 1) of the way down from the highest reading (head) to zero (foot). */
  y: (point: MeasurementRow) => number;
}

/**
 * The plot of the readings of one specimen, or `null` below two readings. Both axes come from the readings only (P-08):
 * time runs from the first to the last date, and the value axis starts at zero and ends at the highest reading, so a
 * change of 2 cm over 53 days looks small (SG-CHART-01). Readings of one day sit in the middle.
 *
 * `measurements` come newest first, as the server sends them: of several readings of one day the first row is the
 * newest, so it ends up last.
 */
export function plotOf(measurements: readonly MeasurementRow[]): Plot | null {
  const points = [...measurements].reverse().sort((a, b) => a.date.localeCompare(b.date));
  const [first, last] = [points[0], points[points.length - 1]];
  if (!first || !last || points.length < 2) return null;
  const values = points.map((p) => p.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const [t0, t1] = [time(first.date), time(last.date)];
  return {
    points,
    first,
    last,
    low,
    high,
    x: (p) => (t1 - t0 < DAY ? 0.5 : (time(p.date) - t0) / (t1 - t0)),
    y: (p) => (high > 0 ? 1 - p.value / high : 1),
  };
}
