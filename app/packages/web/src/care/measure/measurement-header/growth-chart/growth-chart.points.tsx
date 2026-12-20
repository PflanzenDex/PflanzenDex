import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { MeasurementRow } from "@pflanzendex/core";
import { dateText, valueText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { Button } from "@/shared/ui/button";
import type { Plot } from "./chart-plot";
import table from "./growth-chart.de.json";

const t = texts(table);

/** A transparent, round 44 px target over its point; the focus ring and the press come from the button (DS-37). */
const POINT_BUTTON =
  "absolute top-(--top) left-(--left) size-11 -translate-x-1/2 -translate-y-1/2 rounded-full p-0";

/**
 * The touch targets of the points (US-WAC-08, SG-TOUCH-01): one transparent 44 px button over each point of the curve, which
 * opens the reading's own sheet. The curve is no widget of its own, so the points are one stop of the keyboard (a roving
 * tabindex): Tab enters at the newest point, the arrow keys, Home and End walk the points in date order. Where readings lie
 * close together the later point is on top; the list under the chart reaches every reading, so no reading depends on the chart.
 */
export function PointButtons(props: {
  plot: Plot;
  onPick: (row: MeasurementRow, opener: HTMLElement) => void;
}) {
  const { plot, onPick } = props;
  const { points, x, y } = plot;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const [stop, setStop] = useState(points.length - 1);
  const current = Math.min(stop, points.length - 1);
  const move = (event: KeyboardEvent, from: number) => {
    const last = points.length - 1;
    const to =
      event.key === "ArrowLeft" || event.key === "ArrowUp"
        ? Math.max(0, from - 1)
        : event.key === "ArrowRight" || event.key === "ArrowDown"
          ? Math.min(last, from + 1)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (to === null) return;
    event.preventDefault();
    buttons.current[to]?.focus();
  };
  return (
    <>
      {points.map((p, index) => (
        <Button
          key={p.id}
          ref={(node) => {
            buttons.current[index] = node;
          }}
          variant="ghost"
          size="icon"
          aria-haspopup="dialog"
          aria-label={t("point", { value: valueText(p.value), date: dateText(p.date) })}
          tabIndex={index === current ? 0 : -1}
          style={{ "--left": `${x(p) * 100}%`, "--top": `${y(p) * 100}%` } as CSSProperties}
          className={POINT_BUTTON}
          onFocus={() => setStop(index)}
          onKeyDown={(event) => move(event, index)}
          onClick={(event) => onPick(p, event.currentTarget)}
        />
      ))}
    </>
  );
}
