import type { ReactNode } from "react";
import type { GrowthTrend, Trend } from "@pflanzendex/core";
import { cn } from "@/shared/lib/utils";
import { NBSP, texts } from "@/shared/lib/text-rules/texts";
import {
  TREND_TEXT,
  growthLines,
} from "../../../measure/measurement-header/growth-summary/growth-text";
import table from "../plant-growth.de.json";

const t = texts(table);

/**
 * The spans of a reading (US-QS-32, Q-34): the growth, the reason of an unknown growth on a line of its own and the trend. A
 * known growth carries "Trend: …" after a dot; an unknown one has no trend line, only the etiolation text, which then
 * stands alone. `GrowthLines` draws these, `ReadingCopy` reserves them.
 */
function readingOf(growth: GrowthTrend) {
  const lines = growthLines(growth);
  const known = lines.reason === null;
  return {
    rate: t("rate", { rate: lines.rate }),
    reason: lines.reason,
    trend: lines.trend === null ? null : known ? t("trend", { trend: lines.trend }) : lines.trend,
    dot: known,
  };
}

/** Wachstum and trend against the own history only, never a species average (P-08, US-WAC-03); etiolated growth is no success. */
export function GrowthLines({ growth }: { growth: GrowthTrend }) {
  const reading = readingOf(growth);
  return (
    // One line (US-QS-23); it wraps only when the trend sentence needs more room, and the reason of an unknown growth takes its own line.
    <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
      <span>{reading.rate}</span>
      {reading.reason !== null && <span className="basis-full">{reading.reason}</span>}
      {/* The dot sticks to the trend (US-QS-32): a line never ends with " ·" and the trend starts the next line. */}
      {reading.trend !== null && (
        <span>
          {reading.dot && <span aria-hidden="true">·{NBSP}</span>}
          {reading.trend}
        </span>
      )}
    </p>
  );
}

/** The rate of the samples: a wide one, with the minus sign of a shrinking plant, so the longest wording of the rate keeps its room (US-QS-32). */
const SAMPLE_RATE = -999.9;
const TRENDS = Object.keys(TREND_TEXT) as Trend[];

/**
 * The growth readings the frame reserves (US-QS-32): one sample for each reading that `growthTrend` can derive from a course
 * with the rate of `SAMPLE_RATE`, and each trend with and without the success signal (which has no text of its own). The
 * texts come from `growthLines`, never copied here; a test checks that every reading of a derived course, and every
 * `GrowthTrend` that `growthLines` can word, is one of these. There is no exception: the unknown growth with an etiolated last
 * measurement (the growth, the reason and the etiolation text on two lines: four lines at 360 px) is reserved too, so the
 * loaded line never grows past its frame (review of issue 1889, round 2; it replaces the exception of issue 2318, option b).
 */
const SAMPLES: readonly GrowthTrend[] = [
  // No rate: no measurement, or the growth is unknown (one measurement, or less than 90 days between the first and the last).
  { count: 0, ratePerYear: null, trend: null, signal: null },
  { count: 1, ratePerYear: null, trend: null, signal: null },
  // The same with an etiolated last measurement: the etiolation text needs no rate and stands under the reason.
  { count: 1, ratePerYear: null, trend: null, signal: "etiolated" },
  // A rate from two measurements: the hint for the third one, or etiolated growth.
  { count: 2, ratePerYear: SAMPLE_RATE, trend: null, signal: null },
  { count: 2, ratePerYear: SAMPLE_RATE, trend: null, signal: "etiolated" },
  // Three or more: no usable trend yet, each trend with and without the success signal, or etiolated.
  { count: 3, ratePerYear: SAMPLE_RATE, trend: null, signal: null },
  ...TRENDS.flatMap((trend): GrowthTrend[] => [
    { count: 3, ratePerYear: SAMPLE_RATE, trend, signal: null },
    { count: 3, ratePerYear: SAMPLE_RATE, trend, signal: "success" },
  ]),
  { count: 3, ratePerYear: SAMPLE_RATE, trend: "faster", signal: "etiolated" },
];

/** The key of a reading: its growth, its reason and its trend as `growthLines` words them. */
export function readingKey(growth: GrowthTrend): string {
  const lines = growthLines(growth);
  return `${lines.rate}\u0000${lines.reason}\u0000${lines.trend}`;
}

/** The samples with one copy per wording, so the frame holds each reading once. */
function distinctReadings(samples: readonly GrowthTrend[]): GrowthTrend[] {
  const seen = new Set<string>();
  return samples.filter((sample) => {
    const key = readingKey(sample);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const GROWTH_READINGS: readonly GrowthTrend[] = distinctReadings(SAMPLES);

/**
 * The one reading of a plant without a measurement (US-QS-23, owner decision 2026-11-21, issue 2384): the card knows before
 * the request that nothing is measured, so the line can only read "noch keine Messung" and the frame needs no more than that
 * one reading. A plant that shows its first note under "Messen" then fits the overview at 360 x 640.
 */
export const UNMEASURED_READINGS: readonly GrowthTrend[] = GROWTH_READINGS.filter(
  (reading) => reading.count === 0,
);

/**
 * The hidden copy of a reading: the spans of `GrowthLines`, with their texts in attributes that CSS draws
 * (`before:content-[attr(data-reading)]`). The copy holds no text node, so a text query finds only the visible line, and
 * the generated text wraps like the real one (US-QS-32). The attribute values are the texts `GrowthLines` shows.
 */
function ReadingCopy({ growth }: { growth: GrowthTrend }) {
  const reading = readingOf(growth);
  const span = (text: string, className?: string) => (
    <span data-reading={text} className={cn("before:content-[attr(data-reading)]", className)} />
  );
  return (
    <div aria-hidden="true" className="invisible col-start-1 row-start-1">
      <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
        {span(reading.rate)}
        {reading.reason !== null && span(reading.reason, "basis-full")}
        {reading.trend !== null && span(`${reading.dot ? `·${NBSP}` : ""}${reading.trend}`)}
      </p>
    </div>
  );
}

/**
 * The growth line in the height of its longest reading (US-QS-32): every reading is drawn invisibly in one cell, and the
 * visible content shares that cell. The line keeps the height it reserves in every state (loading, loaded, unknown, error),
 * so nothing moves when the trend arrives. The copies are hidden from assistive technology and cannot be focused.
 *
 * Exception (owner decision 2026-11-21, issue 2384): a plant without a measurement (`measured` false) reserves its one
 * reading only, so the overview fits 360 x 640 while the first note stands under "Messen" (US-QS-23). The unmeasured frame
 * then holds one line: the error state (its text and the 44 px retry) is taller and grows it, which is rare and accepted.
 */
export function GrowthFrame({
  children,
  measured = true,
}: {
  children?: ReactNode;
  /** False while the plant has no measurement: only its one reading is reserved (`UNMEASURED_READINGS`). */
  measured?: boolean;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)]">
      {(measured ? GROWTH_READINGS : UNMEASURED_READINGS).map((reading) => (
        <ReadingCopy key={readingKey(reading)} growth={reading} />
      ))}
      <div className="col-start-1 row-start-1 min-w-0">{children}</div>
    </div>
  );
}
