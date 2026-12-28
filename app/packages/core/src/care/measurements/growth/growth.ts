import { QUALITY_CONSPICUOUS, QUALITY_ETIOLATED, type MeasurementRow } from "../types";
import { daysBetween, oldestFirst } from "../../../kernel";
import { growthRate } from "./growth-rate";

/** What the course says about success: etiolated and conspicuous growth never count (US-WAC-04). */
export type GrowthSignal = "etiolated" | "conspicuous" | "success";
/** The signal of a last measurement rated etiolated (US-WAC-04): the quality's own value. */
export const GROWTH_SIGNAL_ETIOLATED: GrowthSignal = QUALITY_ETIOLATED;
/** The signal of a last measurement rated conspicuous (US-WAC-04): the quality's own value. */
export const GROWTH_SIGNAL_CONSPICUOUS: GrowthSignal = QUALITY_CONSPICUOUS;

export type Trend = "faster" | "slower" | "stable";

/** Rate and trend of a specimen's own course (US-WAC-03). `null` means "unknown", never a guess (P-08). */
export interface GrowthTrend {
  /** Number of measurements the evaluation looked at. */
  readonly count: number;
  /**
   * Overall rate in cm/year between the first and the last measurement; `null` (unknown) while they are less than
   * `MIN_GROWTH_SPAN_DAYS` apart (Q-34, `growthRate`).
   */
  readonly ratePerYear: number | null;
  /** Last interval rate against the mean of the previous ones; `null` without a rate or below three usable measurements. */
  readonly trend: Trend | null;
  /**
   * `etiolated` or `conspicuous` if the last measurement is rated so, whatever the rate; `success` only for a faster trend
   * together with a healthy last measurement; otherwise `null` (US-WAC-04). `success` has no text in the views (Q-34).
   */
  readonly signal: GrowthSignal | null;
}

/**
 * Central defaults of the growth evaluation (FR-WAC-03). Assumption, decided by the PO: a last interval rate more than
 * 10 % above or below the mean of the previous ones is faster or slower. It is one place in the logic, not a stored or
 * per-account value; callers may pass another tolerance to `growthTrend` (tests, later tuning).
 */
export const GROWTH_DEFAULTS = { trendTolerance: 0.1 } as const;

/** An option the caller passes is used only if it is a usable non-negative number. */
const usable = (tolerance: number | undefined): number =>
  tolerance !== undefined && Number.isFinite(tolerance) && tolerance >= 0
    ? tolerance
    : GROWTH_DEFAULTS.trendTolerance;

type Point = Pick<MeasurementRow, "date" | "value"> & Partial<Pick<MeasurementRow, "quality">>;

function classify(last: number, previous: readonly number[], tolerance: number): Trend {
  const mean = previous.reduce((a, b) => a + b, 0) / previous.length;
  if (mean === 0) return "stable";
  const deviation = (last - mean) / Math.abs(mean);
  if (deviation > tolerance) return "faster";
  if (deviation < -tolerance) return "slower";
  return "stable";
}

/** Rates per day of every interval of positive length; same-day or reversed intervals are skipped. */
function intervalRates(sorted: readonly Point[]): number[] {
  const rates: number[] = [];
  sorted.forEach((b, k) => {
    const a = sorted[k - 1];
    const days = a ? daysBetween(a.date, b.date) : 0;
    if (a && days > 0) rates.push((b.value - a.value) / days);
  });
  return rates;
}

/** A trend needs two interval rates to compare. */
const MIN_INTERVALS_FOR_TREND = 2;

/** The last interval rate against the mean of the earlier ones; `null` below two intervals of positive length. */
function trendOf(sorted: readonly Point[], tolerance: number): Trend | null {
  const rates = intervalRates(sorted);
  const latest = rates[rates.length - 1];
  return rates.length >= MIN_INTERVALS_FOR_TREND && latest !== undefined
    ? classify(latest, rates.slice(0, -1), tolerance)
    : null;
}

/** The last measurement's quality overrides the trend; a missing quality counts as healthy (US-WAC-02). */
function signalOf(last: Point, trend: Trend | null): GrowthSignal | null {
  if (last.quality === QUALITY_ETIOLATED) return GROWTH_SIGNAL_ETIOLATED;
  if (last.quality === QUALITY_CONSPICUOUS) return GROWTH_SIGNAL_CONSPICUOUS;
  return trend === "faster" ? "success" : null;
}

/**
 * Derives overall rate and trend from the measurements in the order of `MeasurementStore.list`: newest first, and of one
 * day the reading recorded last comes first. They are put oldest first by `oldestFirst`, so the first recorded reading of
 * the first day is the start and the last recorded reading of the last day is the latest (US-WAC-03, US-ACH-05). The rate
 * is `growthRate` of the first and the last measurement: unknown below `MIN_GROWTH_SPAN_DAYS`, so two measurements on one
 * day or a short course yield no rate. A trend exists only with a rate (Q-34), so the success signal never stands without
 * one. Intervals of zero or negative length are skipped. The last measurement's rating (etiolated or conspicuous)
 * overrides the signal and needs no rate (US-WAC-04). Derived on demand, never stored (P-01).
 */
export function growthTrend(
  measurements: readonly Point[],
  options: { readonly tolerance?: number } = {},
): GrowthTrend {
  const sorted = oldestFirst(measurements);
  const [first, last] = [sorted[0], sorted[sorted.length - 1]];
  const count = sorted.length;
  if (!first || !last) return { count, ratePerYear: null, trend: null, signal: null };
  const ratePerYear = growthRate(first, last);
  const trend = ratePerYear === null ? null : trendOf(sorted, usable(options.tolerance));
  return { count, ratePerYear, trend, signal: signalOf(last, trend) };
}
