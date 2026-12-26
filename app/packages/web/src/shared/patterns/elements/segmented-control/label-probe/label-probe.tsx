import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { SegmentedOption } from "../segmented-control";

// How two or three segments fit (issues 2232 and 3074): the measurement and its hidden one-line copy of the labels.

/**
 * Whether every segment of a row fits its equal column (issue 2232): the group's inner width less the gaps, split by the
 * number of segments, against the widest label on one line plus a segment's own padding and border. Pure, so the rule
 * is tested without a layout engine.
 */
export function rowFits(m: {
  inner: number;
  gap: number;
  widest: number;
  chrome: number;
  count: number;
}): boolean {
  if (m.count < 1 || m.inner <= 0) return true;
  const column = (m.inner - m.gap * (m.count - 1)) / m.count;
  return m.widest + m.chrome <= column + 0.5;
}

const px = (v: string) => Number.parseFloat(v) || 0;

/** How two or three segments show: one row of the full labels, one row of the short ones, or one column. */
export type SegmentFit = "row" | "short" | "stacked";

/**
 * Measures, before the first paint and again on every size change (text size, fonts, rotation), whether two or three
 * segments fit one row, first with their full labels, then with their short ones (without the count, SG-CTRL-01). The
 * widths come from hidden copies of the labels on one line in the selected (semibold) weight, because the visible labels
 * wrap once the segments stack and then no longer show their one-line width.
 */
export function useStacked(active: boolean, labels: string) {
  const group = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<SegmentFit>("row");
  useLayoutEffect(() => {
    const g = group.current;
    const p = probe.current;
    if (!active || !g || !p) return;
    const measure = () => {
      const gs = getComputedStyle(g);
      const button = g.querySelector("button");
      const bs = button ? getComputedStyle(button) : undefined;
      const chrome = bs
        ? px(bs.paddingLeft) +
          px(bs.paddingRight) +
          px(bs.borderLeftWidth) +
          px(bs.borderRightWidth)
        : 0;
      const inner = g.clientWidth - px(gs.paddingLeft) - px(gs.paddingRight);
      const copies = Array.from(p.children);
      const full = copies.filter((c) => !c.hasAttribute("data-short"));
      const short = copies.filter((c) => c.hasAttribute("data-short"));
      const fits = (row: Element[]) => {
        const widest = Math.max(0, ...row.map((c) => c.getBoundingClientRect().width));
        const count = row.length;
        return rowFits({ inner, gap: px(gs.columnGap), widest, chrome, count });
      };
      setFit(fits(full) ? "row" : short.length > 0 && fits(short) ? "short" : "stacked");
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(g);
    observer.observe(p);
    return () => observer.disconnect();
  }, [active, labels]);
  return { group, probe, fit };
}

/**
 * The hidden one-line copy of the labels that the row measures (useStacked); never read, never seen. The text is generated
 * content from a data attribute, so the page holds each label once as text (queries by text, find in page).
 */
export function LabelProbe<V extends string>(props: {
  probeRef: RefObject<HTMLDivElement | null>;
  options: readonly SegmentedOption<V>[];
  alerts?: Readonly<Partial<Record<V, string | undefined>>> | undefined;
}) {
  const { options, alerts } = props;
  const short = options.some((o) => o.shortLabel !== undefined);
  const copy = (o: SegmentedOption<V>, label: string, isShort: boolean) => (
    <span
      key={`${o.value}${isShort ? "-short" : ""}`}
      className="inline-flex gap-1"
      data-short={isShort ? "" : undefined}
    >
      <span data-label={label} className="before:content-[attr(data-label)]" />
      {alerts?.[o.value] ? <span className="inline-block size-4" /> : null}
      {o.keyHint ? (
        <span
          data-label={o.keyHint.visible}
          className="hidden font-mono text-xs font-normal before:content-[attr(data-label)] md:inline"
        />
      ) : null}
    </span>
  );
  return (
    <div
      ref={props.probeRef}
      aria-hidden="true"
      className="pointer-events-none invisible absolute top-0 left-0 flex h-0 w-max overflow-hidden text-sm font-semibold whitespace-nowrap"
    >
      {options.map((o) => copy(o, o.label, false))}
      {short ? options.map((o) => copy(o, o.shortLabel ?? o.label, true)) : null}
    </div>
  );
}
