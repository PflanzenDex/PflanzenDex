import {
  GROWTH_SIGNAL_CONSPICUOUS,
  GROWTH_SIGNAL_ETIOLATED,
  MIN_GROWTH_SPAN_DAYS,
  type GrowthTrend,
  type Trend,
} from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./growth-text.de.json";

const t = texts(table);

export const TREND_TEXT: Record<Trend, string> = {
  faster: t("trend.faster"),
  slower: t("trend.slower"),
  stable: t("trend.stable"),
};

/** "36,5 cm/Jahr": measures are in centimeters (US-WAC-01). */
export const rateText = (perYear: number): string =>
  t("rate", { rate: perYear.toLocaleString("de-DE", { maximumFractionDigits: 1 }) });

/**
 * The growth of a plant as the views word it, from one place (US-QS-32, Q-34): the `rate` ("36,5 cm/Jahr", "unbekannt",
 * "noch keine Messung"), the `reason` of an unknown rate (one line, `null` when the rate is known) and the `trend` line, which
 * is `null` where there is nothing to say: a trend exists only with a rate, so no trend line stands under an unknown growth.
 */
export interface GrowthLines {
  readonly rate: string;
  readonly reason: string | null;
  readonly trend: string | null;
}

/** What stands in place of the trend line while the last measurement is no healthy one (US-WAC-04); `null` for any other signal. */
function ratingText(signal: GrowthTrend["signal"]): string | null {
  if (signal === GROWTH_SIGNAL_ETIOLATED) return t("etiolated");
  return signal === GROWTH_SIGNAL_CONSPICUOUS ? t("conspicuous") : null;
}

/** The trend of a growth with a rate: its wording, or what is still missing for one (P-08). */
function trendText(g: GrowthTrend): string {
  if (g.trend) return TREND_TEXT[g.trend];
  return g.count === 2 ? t("trend.third") : t("trend.few");
}

/**
 * What the views say about growth and trend; "unbekannt" where the data does not reach (P-08): a first and a last reading less
 * than `MIN_GROWTH_SPAN_DAYS` apart give no rate. The success signal has no text; the text of an etiolated or a
 * conspicuous last measurement replaces the trend line and needs no rate (US-WAC-04).
 */
export function growthLines(g: GrowthTrend): GrowthLines {
  const rating = ratingText(g.signal);
  if (g.count === 0) return { rate: t("none"), reason: null, trend: null };
  if (g.ratePerYear === null)
    return {
      rate: t("unknown"),
      reason: t("reason", { days: MIN_GROWTH_SPAN_DAYS }),
      trend: rating,
    };
  return { rate: rateText(g.ratePerYear), reason: null, trend: rating ?? trendText(g) };
}
