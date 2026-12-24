import type { CSSProperties } from "react";
import { QUALITY_ETIOLATED, type MeasurementRow } from "@pflanzendex/core";
import { dateText, valueText } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import type { Plot } from "./chart-plot";
import { PointButtons } from "./growth-chart.points";

/*
 * Two layouts, one document order (issue 2707). The wide one has the value axis, the plot and the newest value in three
 * columns. In a box narrower than 14 rem (a query on the box, in rem, so it follows the text size) the label columns left
 * the plot no room: "250,5 cm" at 200 % text took all of 256 px. The compact layout (`@max-[14rem]:`) is a row of items that
 * wrap: the head of the axis above the plot, the plot over the full width with the newest value lying over it at the height
 * of its point (issue 2729), zero and the dates under it. The `order-*` classes move the picture only, not the reading order. The
 * wide layout keeps the plot at 5 rem or more.
 */

/** Opens the reading of a point (US-WAC-08); `opener` is the point's button, where the focus returns. */
export type PickReading = (row: MeasurementRow, opener: HTMLElement) => void;

/** A share from 0 to 1 as a CSS percent: the place of a point in the plot box. */
const percent = (share: number) => `${share * 100}%`;

function Marker(props: { x: number; y: number; etiolated: boolean }) {
  // The place is data, so it goes in as custom properties that the classes read (DS-32).
  const place = { "--left": percent(props.x), "--top": percent(props.y) } as CSSProperties;
  // Etiolated: a hollow diamond in amber (SG-COLOR-04: red is for errors; the shape is the cue, SG-COLOR-05); healthy: a filled
  // circle. Both are centred on their point.
  return props.etiolated ? (
    <span
      data-point="etiolated"
      style={place}
      className="absolute top-(--top) left-(--left) size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-warning-border bg-background"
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
export function PlotBox({ plot, onPick }: { plot: Plot; onPick?: PickReading | undefined }) {
  const { points, high, x, y } = plot;
  return (
    <div className="relative my-2 h-(--plot) @max-[14rem]:mx-2 @max-[14rem]:my-1">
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
      {onPick && <PointButtons plot={plot} onPick={onPick} />}
    </div>
  );
}

/** The labels of the value axis: zero at the foot and the highest reading at the head, nothing between (P-08). Compact: no column (`contents`). */
export function ValueAxis({ high }: { high: number }) {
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
 * curve ends at the newest point and never runs to its right, so the label never lies on it. Compact: no column is left, so
 * the label lies over the plot at its right end and keeps the height of its point (issue 2729): above the point where the line
 * comes from below, below it where the line comes down to it (`below`), so the label stays off the line.
 */
function NewestLabel(props: { last: MeasurementRow; level: number; below: boolean }) {
  return (
    <div className="my-2 ps-1 @max-[14rem]:pointer-events-none @max-[14rem]:absolute @max-[14rem]:inset-x-2 @max-[14rem]:top-1 @max-[14rem]:my-0 @max-[14rem]:ps-0">
      <span
        data-newest
        data-side={props.below ? "below" : "above"}
        style={{ "--level": props.level } as CSSProperties}
        className={cn(
          "relative top-[calc(var(--plot)*var(--level))] block -translate-y-1/2 text-sm font-semibold whitespace-nowrap text-foreground @max-[14rem]:ms-auto @max-[14rem]:w-fit",
          props.below
            ? "@max-[14rem]:translate-y-2"
            : "@max-[14rem]:-translate-y-[calc(100%+0.5rem)]",
        )}
      >
        {valueText(props.last.value)}
      </span>
    </div>
  );
}

/**
 * The plot and the newest value in one box. In the wide layout the box leaves the grid to its two parts (`contents`: the
 * plot in the middle column, the label in the third); in the compact layout it is the one line of the plot, on which the label
 * lies, so the label can follow its point.
 */
export function PlotArea({ plot, onPick }: { plot: Plot; onPick?: PickReading | undefined }) {
  const { points, last } = plot;
  const previous = points[points.length - 2];
  return (
    <div className="contents @max-[14rem]:relative @max-[14rem]:order-3 @max-[14rem]:block @max-[14rem]:basis-full">
      <PlotBox plot={plot} onPick={onPick} />
      <NewestLabel
        last={last}
        level={plot.y(last)}
        below={previous !== undefined && previous.value > last.value}
      />
    </div>
  );
}

/**
 * The first and the last date under the plot, at its left and right end; they wrap onto two lines when the text size
 * leaves no room for both. Readings of one day have one date, in the middle.
 */
export function TimeAxis({ first, last }: { first: MeasurementRow; last: MeasurementRow }) {
  const sameDay = first.date === last.date;
  return (
    <div className="col-start-2 @max-[14rem]:order-5 @max-[14rem]:basis-full">
      <MetaLine justify="split">
        <span data-time="first" className={sameDay ? "mx-auto" : ""}>
          {dateText(first.date)}
        </span>
        {!sameDay && (
          <span data-time="last" className="ml-auto">
            {dateText(last.date)}
          </span>
        )}
      </MetaLine>
    </div>
  );
}
