import type { CSSProperties } from "react";
import { QUALITY_HEALTHY, type MeasurementRow } from "@pflanzendex/core";
import type { Plot } from "./chart-plot";
import { PointButtons } from "./growth-chart.points";

/** Opens the reading of a point (US-WAC-08); `opener` is the point's button, where the focus returns. */
export type PickReading = (row: MeasurementRow, opener: HTMLElement) => void;

/** A share from 0 to 1 as a CSS percent: the place of a point in the plot box. */
const percent = (share: number) => `${share * 100}%`;

function Marker(props: { x: number; y: number; quality: MeasurementRow["quality"] }) {
  // The place is data, so it goes in as custom properties that the classes read (DS-32).
  const place = { "--left": percent(props.x), "--top": percent(props.y) } as CSSProperties;
  // Etiolated or conspicuous (US-WAC-05): a hollow diamond in amber (SG-COLOR-04: red is for errors; the shape is the cue, SG-COLOR-05); healthy: a filled
  // circle. Both are centred on their point.
  return props.quality !== QUALITY_HEALTHY ? (
    <span
      data-point={props.quality}
      style={place}
      className="absolute top-(--top) left-(--left) size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-warning-border bg-background"
    />
  ) : (
    <span
      data-point={QUALITY_HEALTHY}
      style={place}
      className="absolute top-(--top) left-(--left) size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary"
    />
  );
}

/**
 * What is drawn in the plot box: a head line at the highest reading, a foot line at zero (the value axis starts at zero,
 * SG-CHART-01), the curve, the markers and, with `onPick`, a button over each point. The lines are drawn in a stretched box
 * with strokes of a fixed width. The markers are boxes of their own, so the stretch never bends their shape.
 */
export function PlotDrawing({ plot, onPick }: { plot: Plot; onPick?: PickReading | undefined }) {
  const { points, high, x, y } = plot;
  return (
    <>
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
        <Marker key={p.id} x={x(p)} y={y(p)} quality={p.quality} />
      ))}
      {onPick && <PointButtons plot={plot} onPick={onPick} />}
    </>
  );
}
