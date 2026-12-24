import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { MetaLine } from "../../layout/meta-line/meta-line";
import { TextPair } from "../../layout/text-pair/text-pair";

/*
 * Two layouts, one document order (issue 2707). The wide one has the value axis, the plot and the newest value in three
 * columns. In a box narrower than 14 rem (a query on the box, in rem, so it follows the text size) the label columns left
 * the plot no room: "250,5 cm" at 200 % text took all of 256 px. The compact layout (`@max-[14rem]:`) is a row of items that
 * wrap: the head of the axis above the plot, the plot over the full width with the newest value lying over it at the height
 * of its point (issue 2729), zero and the labels under it. The `order-*` classes move the picture only, not the reading order.
 * The wide layout keeps the plot at 5 rem or more.
 */

export type PlotFrameProps = {
  /** What the picture says, in one text for all of it; a `group` when its points are controls, else an `img`. */
  label: string;
  role: "img" | "group";
  /** The height of the plot in rem: it grows with the text size, so the labels beside it never crowd each other (WCAG 1.4.4). */
  height: number;
  /** The labels of the head line (the highest value) and of the foot line; without `max` only the foot line is named. */
  axis: { max?: string | undefined; min: string };
  /**
   * The newest value, level with its point (`level`: 0 at the head line, 1 at the foot line). `below` puts it under the point
   * in the compact layout.
   */
  newest: { text: string; level: number; below: boolean };
  /** The labels under the plot at its two ends; without `to` the one label stands in the middle. */
  ends: { from: string; to?: string | undefined };
  /** A line under the axis, part of the picture. */
  note: ReactNode;
  /** The drawing in the plot box: the lines, the curve, the markers and their controls, placed in percent of the box. */
  children: ReactNode;
};

/**
 * The plot box of a chart with the labels around it (US-QS-15, SG-CHART-01, SG-SHAPE-07, issue 3121). The labels are text of
 * the page, not of the drawing, so they follow the text size of the keeper. The box has 0.5 rem of room above and below: half
 * a line of the labels beside it, so that a label is centred on the head line or on the foot line. The compact layout adds
 * 0.5 rem at both sides: half a marker, so that the first and the last point stay inside the box of the chart. A chart passes
 * no distance and no class.
 */
export function PlotFrame(props: PlotFrameProps) {
  return (
    <div role={props.role} aria-label={props.label} className="@container">
      <TextPair>
        <div
          style={{ "--plot": `${props.height}rem` } as CSSProperties}
          className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2 text-xs leading-4 tabular-nums text-muted-foreground @max-[14rem]:flex @max-[14rem]:flex-wrap @max-[14rem]:items-baseline"
        >
          <ValueAxis {...props.axis} />
          {/* In the wide layout the box leaves the grid to its two parts (`contents`: the plot in the middle column, the label
              in the third); in the compact layout it is the one line of the plot, on which the label lies and follows its point. */}
          <div className="contents @max-[14rem]:relative @max-[14rem]:order-3 @max-[14rem]:block @max-[14rem]:basis-full">
            <div className="relative my-2 h-(--plot) @max-[14rem]:mx-2 @max-[14rem]:my-1">
              {props.children}
            </div>
            <NewestLabel {...props.newest} />
          </div>
          <EndLabels {...props.ends} />
        </div>
        {props.note}
      </TextPair>
    </div>
  );
}

/** The labels of the value axis: the foot line and the head line, nothing between (P-08). Compact: no column (`contents`). */
function ValueAxis({ max, min }: PlotFrameProps["axis"]) {
  return (
    <div className="flex flex-col @max-[14rem]:contents">
      {max !== undefined && (
        <span data-axis="max" className="@max-[14rem]:order-1">
          {max}
        </span>
      )}
      <span data-axis="zero" className="mt-auto @max-[14rem]:order-4 @max-[14rem]:basis-full">
        {min}
      </span>
    </div>
  );
}

/**
 * The newest value, right of the plot and level with its point. The curve ends at the newest point and never runs to its
 * right, so the label never lies on it. Compact: no column is left, so the label lies over the plot at its right end and keeps
 * the height of its point (issue 2729): above the point where the line comes from below, below it where the line comes down to
 * it (`below`), so the label stays off the line.
 */
function NewestLabel({ text, level, below }: PlotFrameProps["newest"]) {
  return (
    <div className="my-2 ps-1 @max-[14rem]:pointer-events-none @max-[14rem]:absolute @max-[14rem]:inset-x-2 @max-[14rem]:top-1 @max-[14rem]:my-0 @max-[14rem]:ps-0">
      <span
        data-newest
        data-side={below ? "below" : "above"}
        style={{ "--level": level } as CSSProperties}
        className={cn(
          "relative top-[calc(var(--plot)*var(--level))] block -translate-y-1/2 text-sm font-semibold whitespace-nowrap text-foreground @max-[14rem]:ms-auto @max-[14rem]:w-fit",
          below ? "@max-[14rem]:translate-y-2" : "@max-[14rem]:-translate-y-[calc(100%+0.5rem)]",
        )}
      >
        {text}
      </span>
    </div>
  );
}

/** The labels under the plot at its two ends; they wrap onto two lines when the text size leaves no room for both. */
function EndLabels({ from, to }: PlotFrameProps["ends"]) {
  return (
    <div className="col-start-2 @max-[14rem]:order-5 @max-[14rem]:basis-full">
      <MetaLine justify="split">
        <span data-time="first" className={to === undefined ? "mx-auto" : ""}>
          {from}
        </span>
        {to !== undefined && (
          <span data-time="last" className="ml-auto">
            {to}
          </span>
        )}
      </MetaLine>
    </div>
  );
}
