import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { BAR_STAGE, type BarStage } from "./bar-stage";

type Fit = { stage: BarStage; signature: string };

/** The next stage that changes something: a row without a parent's title skips the chevron, one without a text action skips the menu. */
function nextStage(stage: BarStage, has: { backTitle: boolean; textAction: boolean }): BarStage {
  let next = stage + 1;
  if (next === BAR_STAGE.chevron && !has.backTitle) next += 1;
  if (next === BAR_STAGE.menu && !has.textAction) next += 1;
  return Math.min(next, BAR_STAGE.grow) as BarStage;
}

/** The title is wider than its box: it is on one line and does not fit, or one word is wider than the box. */
function overflows(heading: HTMLElement): boolean {
  return heading.scrollWidth > heading.clientWidth + 1;
}

/**
 * The stage of the row of the top bar and the refs it measures. It starts at stage 0 and, in a layout effect before the browser
 * paints, steps on while the title is wider than its box. It starts again from stage 0 when the title, the way back or the
 * actions change (`signature`), when the row gets another width, when the font has loaded, and when the title changes its size and
 * no longer fits: a keeper's own text spacing or text size (WCAG 1.4.12, 1.4.4) reaches a page that already stands, and the row
 * keeps its width then. Outside the bar (`enabled` is false) it measures nothing and the stage stays 0.
 */
export function useBarFit(input: {
  enabled: boolean;
  backTitle: boolean;
  textAction: boolean;
  signature: string;
}) {
  const { enabled, backTitle, textAction, signature } = input;
  const rowRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [fit, setFit] = useState<Fit>({ stage: BAR_STAGE.full, signature });
  // Another title, way back or set of actions: the old stage says nothing about it (derived state, set while rendering).
  if (fit.signature !== signature) setFit({ stage: BAR_STAGE.full, signature });
  const stage = fit.signature === signature ? fit.stage : BAR_STAGE.full;

  // Runs again for each new `fit` object, also when the stage stays (the restart of a resize), and steps on while the title is wider than its box.
  useLayoutEffect(() => {
    const heading = headingRef.current;
    if (!enabled || heading === null || stage === BAR_STAGE.grow || !overflows(heading)) return;
    setFit({ stage: nextStage(stage, { backTitle, textAction }), signature });
  }, [enabled, fit, stage, backTitle, textAction, signature]);

  useLayoutEffect(() => {
    const row = rowRef.current;
    const heading = headingRef.current;
    if (!enabled || row === null || heading === null) return;
    let live = true;
    // A new object, also at stage 0: the row measures again even where the stage stays, since the room is another.
    const restart = () => flushSync(() => setFit((was) => ({ ...was, stage: BAR_STAGE.full })));
    let width = row.clientWidth;
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            if (row.clientWidth === width && !overflows(heading)) return;
            width = row.clientWidth;
            restart();
          });
    observer?.observe(row);
    observer?.observe(heading);
    // The webfont is wider or narrower than the one the first measure used.
    if ("fonts" in document) void document.fonts.ready.then(() => live && restart());
    return () => {
      live = false;
      observer?.disconnect();
    };
  }, [enabled]);

  return { stage: enabled ? stage : BAR_STAGE.full, rowRef, headingRef };
}
