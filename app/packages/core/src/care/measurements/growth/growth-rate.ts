import { DAYS_PER_YEAR, daysBetween } from "../../../kernel";

/**
 * The shortest span between the first and the last reading that gives a growth rate (Q-34, owner decision 2026-12-06,
 * issue 1982): below it the growth is unknown, however far the value moved. It is the one place that says "90 days";
 * the sheet, the plant page, the records, the year in review and the AI read all derive their rate from `growthRate`.
 */
export const MIN_GROWTH_SPAN_DAYS = 90;

/** A reading as the rate needs it: the local calendar date `YYYY-MM-DD` (NFR-08) and the value in cm. */
export interface RatePoint {
  readonly date: string;
  readonly value: number;
}

/**
 * The growth in cm/year between a first and a last reading: (delta value / delta days) x 365. `null` (unknown, P-08) when
 * the two are less than `MIN_GROWTH_SPAN_DAYS` apart: the same day, a reversed pair or a short course never becomes a rate
 * (F-0208: a slip of one day turned into "3.633.575 cm/Jahr"). Derived on demand, never stored (P-01).
 */
export function growthRate(first: RatePoint, last: RatePoint): number | null {
  const days = daysBetween(first.date, last.date);
  return days >= MIN_GROWTH_SPAN_DAYS ? ((last.value - first.value) / days) * DAYS_PER_YEAR : null;
}
