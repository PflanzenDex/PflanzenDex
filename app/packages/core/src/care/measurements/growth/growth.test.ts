import { describe, expect, it } from "vitest";
import { DAYS_PER_YEAR, MS_PER_DAY } from "../../../kernel";
import type { Quality } from "../types";
import { GROWTH_DEFAULTS, growthTrend } from "./growth";
import { MIN_GROWTH_SPAN_DAYS } from "./growth-rate";

/** The calendar date `n` days after 2026-01-01: the courses below are written in days, so a span is easy to read. */
const day = (n: number): string => {
  const d = new Date(Date.UTC(2026, 0, 1) + n * MS_PER_DAY);
  const two = (v: number) => String(v).padStart(2, "0");
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
};
const m = (n: number, value: number) => ({ date: day(n), value });
/** Readings 100 days apart: each interval is longer than the minimum span of a growth rate (Q-34). */
const STEP = MIN_GROWTH_SPAN_DAYS + 10;

describe("US-WAC-03 growth rate and trend against the own average", () => {
  it("zero measurements: no rate, no trend", () => {
    expect(growthTrend([])).toEqual({ count: 0, ratePerYear: null, trend: null, signal: null });
  });

  it("one measurement: no rate yet", () => {
    expect(growthTrend([m(0, 10)])).toEqual({
      count: 1,
      ratePerYear: null,
      trend: null,
      signal: null,
    });
  });

  it("two measurements: overall rate in cm/year = (delta value / delta days) x 365, no trend yet", () => {
    const r = growthTrend([m(0, 10), m(STEP, 11)]);
    expect(r.count).toBe(2);
    expect(r.ratePerYear).toBeCloseTo((1 / STEP) * DAYS_PER_YEAR, 10);
    expect(r.trend).toBeNull();
  });

  it("the rate runs between the first and the last measurement and can be negative", () => {
    const r = growthTrend([m(0, 10), m(2 * STEP, 14), m(STEP, 9)]);
    expect(r.ratePerYear).toBeCloseTo((4 / (2 * STEP)) * DAYS_PER_YEAR, 10);
    expect(growthTrend([m(0, 10), m(STEP, 9)]).ratePerYear).toBeCloseTo(
      (-1 / STEP) * DAYS_PER_YEAR,
      10,
    );
  });

  it("sorts by date before evaluating (newest-first input gives the same result)", () => {
    const asc = [m(0, 10), m(STEP, 11), m(2 * STEP, 13)];
    expect(growthTrend([...asc].reverse())).toEqual(growthTrend(asc));
  });

  it("three measurements: last interval rate more than 10 % above the mean of the previous ones is faster", () => {
    // intervals of 100 days: 1 cm, then 1.2 cm: +20 %
    expect(growthTrend([m(0, 10), m(STEP, 11), m(2 * STEP, 12.2)]).trend).toBe("faster");
  });

  it("more than 10 % below the mean is slower", () => {
    expect(growthTrend([m(0, 10), m(STEP, 12), m(2 * STEP, 12.8)]).trend).toBe("slower");
  });

  it("within +-10 % is stable", () => {
    expect(growthTrend([m(0, 10), m(STEP, 11), m(2 * STEP, 12.05)]).trend).toBe("stable");
    expect(growthTrend([m(0, 10), m(STEP, 11), m(2 * STEP, 11.95)]).trend).toBe("stable");
  });

  it("uses the mean of ALL previous interval rates, not only the one before", () => {
    // per 100 days: 2, 0, 1.1 -> mean of the previous rates 1 -> +10 % is stable
    const r = growthTrend([m(0, 10), m(STEP, 12), m(2 * STEP, 12), m(3 * STEP, 13.1)]);
    expect(r.trend).toBe("stable");
    const faster = growthTrend([m(0, 10), m(STEP, 12), m(2 * STEP, 12), m(3 * STEP, 13.2)]);
    expect(faster.trend).toBe("faster");
  });

  it("a mean of 0 counts as stable", () => {
    expect(growthTrend([m(0, 10), m(STEP, 10), m(2 * STEP, 15)]).trend).toBe("stable");
  });

  it("two measurements on the same day give no rate", () => {
    const r = growthTrend([m(0, 10), m(0, 12)]);
    expect(r).toEqual({ count: 2, ratePerYear: null, trend: null, signal: null });
  });

  it("an interval of zero days is skipped and never divides by zero", () => {
    // The store's order: of the two readings of day 0 the one recorded last (11) comes first; the first recorded is 10.
    const r = growthTrend([m(STEP, 12), m(0, 11), m(0, 10)]);
    expect(r.ratePerYear).toBeCloseTo((2 / STEP) * DAYS_PER_YEAR, 10);
    expect(r.trend).toBeNull();
    expect(Number.isFinite(r.ratePerYear)).toBe(true);
  });

  it("does not compare with a species average (P-08): the result has no such field", () => {
    expect(Object.keys(growthTrend([m(0, 1), m(STEP, 2)])).sort()).toEqual([
      "count",
      "ratePerYear",
      "signal",
      "trend",
    ]);
  });
});

describe("US-QS-32 · Q-34 · F-0208 no growth statement before the minimum span between first and last reading", () => {
  it("US-QS-32 two readings 89 days apart: no rate, however far the value moved", () => {
    const r = growthTrend([m(0, 10), m(MIN_GROWTH_SPAN_DAYS - 1, 30)]);
    expect(r).toEqual({ count: 2, ratePerYear: null, trend: null, signal: null });
  });

  it("US-QS-32 two readings 90 days apart: the rate is known", () => {
    expect(growthTrend([m(0, 10), m(MIN_GROWTH_SPAN_DAYS, 11)]).ratePerYear).not.toBeNull();
  });

  it("US-QS-32 · F-0208 a typing slip a day after the last reading (44 cm, then 9999 cm): unknown, not 3.633.575 cm/year", () => {
    const r = growthTrend([m(0, 44), m(1, 9999)]);
    expect(r.ratePerYear).toBeNull();
    expect(r.trend).toBeNull();
    expect(r.signal).toBeNull();
  });

  it("US-QS-32 the honest short course of the review (25 to 26 cm in 39 days) is unknown too", () => {
    expect(growthTrend([m(0, 25), m(39, 26)]).ratePerYear).toBeNull();
  });

  it("US-QS-32 a trend needs a rate: three readings inside 89 days show no trend, and no success signal follows", () => {
    // intervals of 40 days: 1 cm, then 1.2 cm would be "faster" if the span counted
    const r = growthTrend([m(0, 10), m(40, 11), m(80, 12.2)]);
    expect(r).toEqual({ count: 3, ratePerYear: null, trend: null, signal: null });
  });

  it("US-QS-32 the span counts from the first to the last reading, not per interval", () => {
    // three intervals of 40 days: each is short, the whole course is 120 days
    const r = growthTrend([m(0, 10), m(40, 11), m(80, 12), m(120, 13.5)]);
    expect(r.ratePerYear).toBeCloseTo((3.5 / 120) * DAYS_PER_YEAR, 10);
    expect(r.trend).toBe("faster");
  });
});

const q = (n: number, value: number, quality: Quality) => ({
  date: day(n),
  value,
  quality,
});
// intervals of 100 days: 1 cm, then 1.2 cm: trend faster
const FASTER = [q(0, 10, "healthy"), q(STEP, 11, "healthy")] as const;

describe("US-WAC-04 etiolation overrides the trend", () => {
  it("last measurement etiolated: signal etiolated, regardless of the rate (rate stays visible)", () => {
    const r = growthTrend([...FASTER, q(2 * STEP, 12.2, "etiolated")]);
    expect(r.signal).toBe("etiolated");
    expect(r.trend).toBe("faster");
    expect(r.ratePerYear).toBeCloseTo((2.2 / (2 * STEP)) * DAYS_PER_YEAR, 10);
  });

  it("etiolated with falling rate or without a trend is still etiolated", () => {
    expect(growthTrend([q(0, 10, "healthy"), q(STEP, 9, "etiolated")]).signal).toBe("etiolated");
    expect(growthTrend([q(0, 10, "etiolated")]).signal).toBe("etiolated");
  });

  it("US-QS-32 an etiolated last measurement stays etiolated with no rate yet: the rating is no growth statement", () => {
    const r = growthTrend([q(0, 10, "healthy"), q(5, 9, "etiolated")]);
    expect(r).toEqual({ count: 2, ratePerYear: null, trend: null, signal: "etiolated" });
  });

  it("a rising trend is a success signal only together with a healthy last measurement", () => {
    expect(growthTrend([...FASTER, q(2 * STEP, 12.2, "healthy")]).signal).toBe("success");
  });

  it("an earlier etiolated measurement does not override a healthy last one", () => {
    const r = growthTrend([
      q(0, 10, "etiolated"),
      q(STEP, 11, "healthy"),
      q(2 * STEP, 12.2, "healthy"),
    ]);
    expect(r.signal).toBe("success");
  });

  it("the last measurement is the latest by date, however the rows are ordered", () => {
    const r = growthTrend([q(2 * STEP, 12.2, "etiolated"), ...FASTER].reverse());
    expect(r.signal).toBe("etiolated");
  });

  it("no rising trend and healthy: no success signal; missing quality counts as healthy", () => {
    expect(growthTrend([...FASTER, q(2 * STEP, 12.05, "healthy")]).signal).toBeNull();
    expect(growthTrend([m(0, 1), m(STEP, 2)]).signal).toBeNull();
  });

  it("US-WAC-04 a conspicuous last measurement: the signal conspicuous, the rate stays, a faster trend is no success", () => {
    const r = growthTrend([...FASTER, q(2 * STEP, 12.2, "conspicuous")]);
    expect(r.signal).toBe("conspicuous");
    expect(r.trend).toBe("faster");
    expect(r.ratePerYear).toBeCloseTo((2.2 / (2 * STEP)) * DAYS_PER_YEAR, 10);
  });

  it("US-WAC-04 a conspicuous last measurement needs no rate, as etiolation needs none", () => {
    const r = growthTrend([q(0, 10, "healthy"), q(5, 9, "conspicuous")]);
    expect(r).toEqual({ count: 2, ratePerYear: null, trend: null, signal: "conspicuous" });
  });

  it("US-WAC-04 an earlier conspicuous measurement does not override a healthy last one", () => {
    const r = growthTrend([
      q(0, 10, "conspicuous"),
      q(STEP, 11, "conspicuous"),
      q(2 * STEP, 12.2, "healthy"),
    ]);
    expect(r.signal).toBe("success");
  });

  it("no measurement: no signal", () => {
    expect(growthTrend([]).signal).toBeNull();
  });
});

describe("FR-WAC-03 the trend threshold is a central default", () => {
  // intervals of 100 days: 1 cm, then 1.2 cm: +20 % against the mean of the previous rates
  const faster = [m(0, 10), m(STEP, 11), m(2 * STEP, 12.2)];

  it("the default is 10 % and lives in one place", () => {
    expect(GROWTH_DEFAULTS.trendTolerance).toBe(0.1);
    expect(growthTrend(faster).trend).toBe("faster");
  });

  it("a wider tolerance turns the same course stable, a narrower one keeps it faster", () => {
    expect(growthTrend(faster, { tolerance: 0.3 }).trend).toBe("stable");
    expect(growthTrend(faster, { tolerance: 0.05 }).trend).toBe("faster");
  });

  it("an unusable tolerance (negative, NaN, infinite) falls back to the default instead of inventing a rule", () => {
    for (const tolerance of [-1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(growthTrend(faster, { tolerance }).trend).toBe("faster");
  });

  it("the threshold is no account setting: the view derives with the default (no stored value)", () => {
    expect(Object.keys(GROWTH_DEFAULTS)).toEqual(["trendTolerance"]);
  });
});

describe("US-WAC-03 · US-ACH-05 two readings of one day in the store's order", () => {
  // The fixtures are written in recording order. The store lists them newest first, and of one day the reading recorded
  // last comes first, so the tests hand over the reversed list.
  const inStoreOrder = <T>(recorded: readonly T[]): T[] => [...recorded].reverse();

  it("US-WAC-03 the rate runs from the reading recorded first on the first day to the last reading", () => {
    // Recorded: 10 and then 11 on day 0, 12 at STEP, 14 at 2 STEP.
    const r = growthTrend(inStoreOrder([m(0, 10), m(0, 11), m(STEP, 12), m(2 * STEP, 14)]));
    expect(r.ratePerYear).toBeCloseTo((4 / (2 * STEP)) * DAYS_PER_YEAR, 10);
  });

  it("US-WAC-03 the trend uses the interval that starts at the reading recorded last on its day", () => {
    // Intervals from the latest reading of day 0: 11 to 12 (1 cm), then 12 to 14 (2 cm): the last is 100 % above: faster.
    const r = growthTrend(inStoreOrder([m(0, 10), m(0, 11), m(STEP, 12), m(2 * STEP, 14)]));
    expect(r.trend).toBe("faster");
  });

  it("US-ACH-05 the etiolation signal reads the reading recorded last on the last day", () => {
    // Recorded: 10 on day 0, then 12 (healthy) and 13 (etiolated, recorded last) on the same later day.
    const r = growthTrend(
      inStoreOrder([q(0, 10, "healthy"), q(STEP, 12, "healthy"), q(STEP, 13, "etiolated")]),
    );
    expect(r.signal).toBe("etiolated");
  });
});
