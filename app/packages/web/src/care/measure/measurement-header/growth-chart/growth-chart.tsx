import type { CSSProperties } from "react";
import { QUALITY_ETIOLATED, type MeasurementRow } from "@pflanzendex/core";
import { dateText, rangeText, valueText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { PLOT_REM, plotOf } from "./chart-plot";
import { PlotArea, TimeAxis, ValueAxis, type PickReading } from "./growth-chart.parts";
import table from "./growth-chart.de.json";

const t = texts(table);

/**
 * History chart of a specimen: value over time from its own measurements, etiolated ones marked (US-WAC-05). It shows
 * what SG-CHART-01 asks for: the first and the last date, the value range with its unit, the newest point with its
 * value and a value axis from zero to the highest reading. Every label comes from the readings (P-08): no scale
 * with invented steps, no value between two readings. The labels are text of the page, not of the drawing, so they
 * follow the text size of the keeper (WCAG 1.4.4); the picture has one text alternative for all of it.
 */
export function GrowthChart({
  measurements,
  onPick,
}: {
  measurements: readonly MeasurementRow[];
  /** Makes every point a button that opens its reading (US-WAC-08); without it the chart is one picture. */
  onPick?: PickReading;
}) {
  const plot = plotOf(measurements);
  if (!plot) return <p className="text-muted-foreground">{t("empty")}</p>;
  const { points, first, last, low, high } = plot;
  const etiolated = points.filter((p) => p.quality === QUALITY_ETIOLATED).length;
  const summary = [
    t("summary", {
      count: points.length,
      from: dateText(first.date),
      to: dateText(last.date),
      low: valueText(low),
      high: valueText(high),
      last: valueText(last.value),
    }),
    ...(etiolated ? [t("summary.etiolated", { count: etiolated })] : []),
  ].join(", ");
  return (
    <div className="max-w-xl">
      <TextPair as="figure">
        <div role={onPick ? "group" : "img"} aria-label={summary} className="@container">
          <TextPair>
            <div
              style={{ "--plot": `${PLOT_REM}rem` } as CSSProperties}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2 text-xs leading-4 tabular-nums text-muted-foreground @max-[14rem]:flex @max-[14rem]:flex-wrap @max-[14rem]:items-baseline"
            >
              <ValueAxis high={high} />
              <PlotArea plot={plot} onPick={onPick} />
              <TimeAxis first={first} last={last} />
            </div>
            <p className="m-0 text-sm text-muted-foreground tabular-nums">
              {t("range.label")}{" "}
              <span data-range className="font-semibold whitespace-nowrap text-foreground">
                {rangeText(low, high)}
              </span>
            </p>
          </TextPair>
        </div>
        <figcaption className="text-sm text-muted-foreground">{t("legend")}</figcaption>
      </TextPair>
    </div>
  );
}
