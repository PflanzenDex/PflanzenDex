import { QUALITY_HEALTHY } from "../../kernel";
// Personal records and growth moments (US-ACH-05): a specimen is compared with its own history only, never with other
// specimens, species averages or other keepers (P-08, FR-ACH-04). Etiolated growth never counts as success (US-WAC-04,
// FR-ACH-05). Pure; the rate and the trend of the care module are passed in because this module imports nothing but the
// kernel: the rate is `growthRate` (one derivation, with its minimum span, US-QS-32), so a short course is unknown here too.

/** A reading as the rate of the care module takes it. */
export interface RateReading {
  /** Local calendar date `YYYY-MM-DD` (NFR-08). */
  readonly date: string;
  readonly value: number;
}

/** The growth in cm/year between a first and a last reading, or `null` while it is unknown: `growthRate` of the care module. */
export type RateOf = (first: RateReading, last: RateReading) => number | null;

/** What the care module derives for the moments: the rate between two readings and the trend of a course (US-QS-32). */
export interface GrowthDerivation {
  readonly rateOf: RateOf;
  readonly trendOf: (upTo: readonly RecordPoint[]) => string | null;
}

/** A rate needs a first and a last measurement. */
const MIN_MEASUREMENTS_FOR_RATE = 2;

export interface RecordPoint {
  readonly id: string;
  /** Local calendar date `YYYY-MM-DD` (NFR-08). */
  readonly date: string;
  /** In the unit of the growth measure of the species (cm). */
  readonly value: number;
  readonly quality: "healthy" | "etiolated";
}

export type GrowthMoment =
  /** Fewer than 2 measurements or no rate yet (a span below the minimum of `growthRate`): unknown, never a record (P-08). */
  | { readonly kind: "unknown" }
  /** Etiolated, slower or without growth: no moment, no record, no achievement. */
  | { readonly kind: "none" }
  | {
      readonly kind: "moment";
      /** The date of the first measurement ("since"). */
      readonly since: string;
      /** Growth since the first measurement, in the unit of the measure. */
      readonly growth: number;
      readonly ratePerYear: number;
      /** Set when the yearly rate beats the specimen's own earlier best. */
      readonly record: { readonly ratePerYear: number } | null;
    };

export interface GrowthMoments {
  /** The moment of the newest measurement (the measurement result). */
  readonly latest: GrowthMoment;
  /** The ids of the measurements that set a personal record (the history of the specimen). */
  readonly records: readonly string[];
}

/**
 * Oldest first. The input is the order of `MeasurementStore.list`: newest first, and of one day the reading recorded last
 * comes first. Reversing it before the stable sort keeps the readings of one day in the order they were recorded, so the
 * first one of the first day is the start and the last one is the latest (US-ACH-05).
 */
const sortByDate = (points: readonly RecordPoint[]): RecordPoint[] =>
  [...points]
    .reverse()
    .map((point, i) => ({ point, i }))
    .sort((a, b) => a.point.date.localeCompare(b.point.date) || a.i - b.i)
    .map((x) => x.point);

/** The moment of `list[k]` given the earlier best rate (`null` = none yet). */
function momentAt(
  list: readonly RecordPoint[],
  k: number,
  rates: { readonly rate: number; readonly best: number | null },
  trend: string | null,
): GrowthMoment {
  const { rate, best } = rates;
  const first = list[0] as RecordPoint;
  const growth = (list[k] as RecordPoint).value - first.value;
  if ((list[k] as RecordPoint).quality !== QUALITY_HEALTHY || growth <= 0 || trend === "slower") {
    return { kind: "none" };
  }
  const record = best !== null && rate > best ? { ratePerYear: rate } : null;
  return { kind: "moment", since: first.date, growth, ratePerYear: rate, record };
}

/**
 * The growth moment of every measurement of one specimen, in date order. `points` is in the order of
 * `MeasurementStore.list`: newest first, and of one day the reading recorded last first. Readings of one day count in the
 * order they were recorded: the first of the first day is the start, the last one is the latest (US-ACH-05).
 *
 * A moment needs a usable rate (`derive.rateOf` from the first measurement to this one), a healthy measurement, a trend
 * that is not "slower" (`derive.trendOf`, evaluated on the measurements up to that point) and real growth. A record needs
 * an earlier healthy rate to beat: the first usable rate is a moment, not a record (assumption, decided by the PO).
 */
export function growthMoments(
  points: readonly RecordPoint[],
  derive: GrowthDerivation,
): GrowthMoments {
  const list = sortByDate(points);
  const records: string[] = [];
  let best: number | null = null;
  let latest: GrowthMoment = { kind: "unknown" };
  for (let k = 1; k < list.length; k++) {
    const rate = derive.rateOf(list[0] as RecordPoint, list[k] as RecordPoint);
    if (rate === null) {
      latest = { kind: "unknown" };
      continue;
    }
    latest = momentAt(list, k, { rate, best }, derive.trendOf(list.slice(0, k + 1)));
    if (latest.kind === "moment" && latest.record) records.push((list[k] as RecordPoint).id);
    if ((list[k] as RecordPoint).quality === QUALITY_HEALTHY && (best === null || rate > best))
      best = rate;
  }
  if (list.length < MIN_MEASUREMENTS_FOR_RATE) latest = { kind: "unknown" };
  return { latest, records };
}
