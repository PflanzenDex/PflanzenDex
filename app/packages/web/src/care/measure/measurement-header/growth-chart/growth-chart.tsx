import type { CSSProperties } from "react";
import { QUALITY_ETIOLATED, type MeasurementRow } from "@pflanzendex/core";
import { dateText, rangeText, valueText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { PLOT_REM, plotOf, type Plot } from "./chart-plot";
import table from "./growth-chart.de.json";

const t = texts(table);

/*
 * Two layouts, one document order (issue 2707). The wide one has the value axis, the plot and the newest value in three
 * columns. In a box narrower than 14 rem (a query on the box, in rem, so it follows the text size) the label columns left
 * the plot no room: "250,5 cm" at 200 % text took all of 256 px. The compact layout (`@max-[14rem]:`) is a row of items that
 * wrap: the head of the axis and the newest value above the plot, the plot over the full width, zero and the dates under it.
 * The `order-*` classes move the picture only, not the reading order. The wide layout keeps the plot at 5 rem or more.
 */

/** A share from 0 to 1 as a CSS percent: the place of a point in the plot box. */
const percent = (share: number) => `${share * 100}%`;

function Marker(props: { x: number; y: number; etiolated: boolean }) {
  // The place is data, so it goes in as custom properties that the classes read (DS-32).
  const place = { "--left": percent(props.x), "--top": percent(props.y) } as CSSProperties;
  // Etiolated: a hollow diamond (shape, not only colour); healthy: a filled circle. Both are centred on their point.
  return props.etiolated ? (
    <span
      data-point="etiolated"
      style={place}
      className="absolute top-(--top) left-(--left) size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-destructive bg-background"
    />
  ) : (
    <span
      data-point="healthy"
      style={place}
      className="absolute top-(--top) left-(--left) size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary"
    />
  );
}

/**
 * The plot box: a head line at the highest reading, a foot line at zero (the value axis starts at zero, SG-CHART-01),
 * the curve and the markers. The lines are drawn in a stretched box with strokes of a fixed width. The markers are
 * boxes of their own, so the stretch never bends their shape. The box has 0.5 rem of room above and below: half a
 * line of the labels beside it, so that a label is centred on the head line or on the foot line. The compact layout adds
 * 0.5 rem at both sides: half a marker, so that the first and the last point stay inside the box of the chart.
 */
function PlotBox({ plot }: { plot: Plot }) {
  const { points, high, x, y } = plot;
  return (
    <div className="relative my-2 h-(--plot) @max-[14rem]:order-3 @max-[14rem]:mx-2 @max-[14rem]:my-1 @max-[14rem]:basis-full">
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
      >
        {high > 0 && (
          <line
            x1={0}
            y1={0}
            x2={100}
            y2={0}
            className="stroke-border"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <line
          x1={0}
          y1={100}
          x2={100}
          y2={100}
          className="stroke-input"
          vectorEffect="non-scaling-stroke"
        />
        <polyline
          points={points.map((p) => `${x(p) * 100},${y(p) * 100}`).join(" ")}
          fill="none"
          className="stroke-muted-foreground"
          strokeWidth={1.5}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {points.map((p) => (
        <Marker key={p.id} x={x(p)} y={y(p)} etiolated={p.quality === QUALITY_ETIOLATED} />
      ))}
    </div>
  );
}

/** The labels of the value axis: zero at the foot and the highest reading at the head, nothing between (P-08). Compact: no column (`contents`). */
function ValueAxis({ high }: { high: number }) {
  return (
    <div className="flex flex-col @max-[14rem]:contents">
      {high > 0 && (
        <span data-axis="max" className="@max-[14rem]:order-1">
          {valueText(high)}
        </span>
      )}
      <span data-axis="zero" className="mt-auto @max-[14rem]:order-4 @max-[14rem]:basis-full">
        {valueText(0)}
      </span>
    </div>
  );
}

/**
 * The newest value, right of the plot and level with its point (`level`: 0 at the head line, 1 at the foot line). The
 * curve ends at the newest point and never runs to its right, so the label never lies on it. Compact: above the plot's right end.
 */
function NewestLabel({ last, level }: { last: MeasurementRow; level: number }) {
  return (
    <div className="my-2 ps-1 @max-[14rem]:order-2 @max-[14rem]:my-0 @max-[14rem]:ms-auto @max-[14rem]:ps-0">
      <span
        data-newest
        style={{ "--level": level } as CSSProperties}
        className="relative top-[calc(var(--plot)*var(--level))] block -translate-y-1/2 text-sm font-semibold whitespace-nowrap text-foreground @max-[14rem]:static @max-[14rem]:translate-y-0"
      >
        {valueText(last.value)}
      </span>
    </div>
  );
}

/**
 * The first and the last date under the plot, at its left and right end; they wrap onto two lines when the text size
 * leaves no room for both. Readings of one day have one date, in the middle.
 */
function TimeAxis({ first, last }: { first: MeasurementRow; last: MeasurementRow }) {
  const sameDay = first.date === last.date;
  return (
    <div className="col-start-2 flex flex-wrap justify-between gap-x-2 @max-[14rem]:order-5 @max-[14rem]:basis-full">
      <span data-time="first" className={sameDay ? "mx-auto" : ""}>
        {dateText(first.date)}
      </span>
      {!sameDay && (
        <span data-time="last" className="ml-auto">
          {dateText(last.date)}
        </span>
      )}
    </div>
  );
}

/**
 * History chart of a specimen: value over time from its own measurements, etiolated ones marked (US-WAC-05). It shows
 * what SG-CHART-01 asks for: the first and the last date, the value range with its unit, the newest point with its
 * value and a value axis from zero to the highest reading. Every label comes from the readings (P-08): no scale
 * with invented steps, no value between two readings. The labels are text of the page, not of the drawing, so they
 * follow the text size of the keeper (WCAG 1.4.4); the picture has one text alternative for all of it.
 */
export function GrowthChart({ measurements }: { measurements: readonly MeasurementRow[] }) {
  const plot = plotOf(measurements);
  if (!plot)
    return (
      <p className="text-muted-foreground">
        Ab der 2. Messung siehst du hier den Verlauf als Diagramm.
      </p>
    );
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
    <figure className="m-0 flex max-w-xl flex-col gap-1">
      <div role="img" aria-label={summary} className="@container flex flex-col gap-1">
        <div
          style={{ "--plot": `${PLOT_REM}rem` } as CSSProperties}
          className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2 text-xs leading-4 tabular-nums text-muted-foreground @max-[14rem]:flex @max-[14rem]:flex-wrap @max-[14rem]:items-baseline"
        >
          <ValueAxis high={high} />
          <PlotBox plot={plot} />
          <NewestLabel last={last} level={plot.y(last)} />
          <TimeAxis first={first} last={last} />
        </div>
        <p className="m-0 text-sm text-muted-foreground tabular-nums">
          {t("range.label")}{" "}
          <span data-range className="font-semibold whitespace-nowrap text-foreground">
            {rangeText(low, high)}
          </span>
        </p>
      </div>
      <figcaption className="text-sm text-muted-foreground">
        Kreis: gesund. Raute: vergeilt/dünn; solche Messungen zählen nie als Erfolg.
      </figcaption>
    </figure>
  );
}
