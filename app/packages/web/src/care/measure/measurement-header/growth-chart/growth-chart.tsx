import { QUALITY_CONSPICUOUS, QUALITY_ETIOLATED, type MeasurementRow } from "@pflanzendex/core";
import { dateText, rangeText, valueText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { PlotFrame } from "@/shared/patterns/display/plot-frame/plot-frame";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { PLOT_REM, plotOf } from "./chart-plot";
import { PlotDrawing, type PickReading } from "./growth-chart.parts";
import table from "./growth-chart.de.json";

const t = texts(table);

/**
 * History chart of a specimen: value over time from its own measurements, etiolated and conspicuous ones marked (US-WAC-05). It shows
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
  const previous = points[points.length - 2];
  const countOf = (quality: MeasurementRow["quality"]) =>
    points.filter((p) => p.quality === quality).length;
  const etiolated = countOf(QUALITY_ETIOLATED);
  const conspicuous = countOf(QUALITY_CONSPICUOUS);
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
    ...(conspicuous ? [t("summary.conspicuous", { count: conspicuous })] : []),
  ].join(", ");
  return (
    <div className="max-w-xl">
      <TextPair as="figure">
        <PlotFrame
          role={onPick ? "group" : "img"}
          label={summary}
          height={PLOT_REM}
          axis={{ max: high > 0 ? valueText(high) : undefined, min: valueText(0) }}
          newest={{
            text: valueText(last.value),
            level: plot.y(last),
            below: previous !== undefined && previous.value > last.value,
          }}
          ends={{
            from: dateText(first.date),
            to: first.date === last.date ? undefined : dateText(last.date),
          }}
          note={
            <p className="m-0 text-sm text-muted-foreground tabular-nums">
              {t("range.label")}{" "}
              <span data-range className="font-semibold text-foreground">
                {rangeText(low, high)}
              </span>
            </p>
          }
        >
          <PlotDrawing plot={plot} onPick={onPick} />
        </PlotFrame>
        <figcaption className="text-sm text-muted-foreground">{t("legend")}</figcaption>
      </TextPair>
    </div>
  );
}
