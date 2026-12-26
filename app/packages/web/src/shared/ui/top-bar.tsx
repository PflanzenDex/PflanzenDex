import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import { cn } from "@/shared/lib/utils";
import type { BarState } from "./form-bar.host";
import { useTitleFit } from "./top-bar.fit";

export type TopBarProps = {
  /**
   * The heading of the container (`Drawer.Title`, `DialogPrimitive.Title`, an `h2`): it takes the classes and the ref of the bar,
   * so the container keeps its own accessible title and the focus on open.
   */
  title: React.ReactElement;
  /** Where a form's `FormBar` and the primary action of a layer draw into the bar, and whether a form has done so. */
  bar: BarState;
  /** The close control of a container whose form has no bar actions; "Abbrechen" takes its place when a form has some (SG-SHEET-04). */
  exit: React.ReactNode;
  /** The title is read to assistive technology only (a window too short for the whole bar, SG-FORM-02). */
  readOnlyTitle?: boolean | undefined;
  /** Extra classes of the bar, e.g. its padding. */
  className?: string | undefined;
};

/**
 * The look of the title in the bar (US-QS-15, DS-37): it takes the focus by script, so it draws no browser outline. Its focus
 * ring shows only after keyboard input (the variant of `data-input="keyboard"`, set by `RouteFocus`): a pointer or touch user
 * gets no frame, a keyboard user the ring, inside the box of the title because the bar spans the width of its container.
 */
export const TITLE_LOOK =
  "text-base font-semibold focus-visible:outline-none keyboard-input:focus-visible:ring-2 keyboard-input:focus-visible:ring-inset keyboard-input:focus-visible:ring-ring";

/**
 * The close control of a container whose form has no bar actions (SG-SHEET-04, SG-TOUCH-03): at the leading edge of the bar,
 * where "Abbrechen" stands for a form. 44 px square, and it never shrinks. A caller adds `data-close`, so a layer's focus
 * rules never take it for the first control of the content (US-QS-32).
 */
export const EXIT_LOOK =
  "-ml-2 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-control forced-colors:border forced-colors:border-[color:ButtonText] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The cells of the bar, in the order of the picture and so of the focus (US-QS-32, SG-SHEET-04): the leading control, the
 * title, the trailing control. A form's "Abbrechen" and the layer's close control stand at the leading edge, its
 * confirming action at the trailing edge, one row at every width. The bar is a grid of three columns that keeps the title
 * in the middle (`1fr auto 1fr`); when the title does not fit between the controls the bar is `data-title="below"` and the
 * title takes a row of its own under them, 8 px under the buttons (`useTitleFit`, SG-SHAPE-07). In that form the controls do
 * not share fixed halves: the leading cell is as wide as its label (`auto`) and the trailing cell takes the rest of the row,
 * so "Behandlung sichern" stands on one line of 44 px at 360 px and does not wrap into a two-line pill (issue 3068, SG-SHAPE-02).
 */
const BAR =
  "group/top-bar grid min-w-0 grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-x-2 data-[title=below]:grid-cols-[auto_minmax(0,1fr)] data-[title=below]:gap-y-2";
const LEADING = "col-start-1 row-start-1 flex items-center justify-start gap-2";
const TRAILING =
  "col-start-3 row-start-1 flex items-center justify-end gap-2 group-data-[title=below]/top-bar:col-start-2";
const TITLE_CELL =
  "col-start-2 row-start-1 min-w-0 text-center group-data-[title=between]/top-bar:overflow-hidden group-data-[title=between]/top-bar:whitespace-nowrap group-data-[title=below]/top-bar:col-span-2 group-data-[title=below]/top-bar:col-start-1 group-data-[title=below]/top-bar:row-start-2 group-data-[title=below]/top-bar:break-words group-data-[title=below]/top-bar:hyphens-auto";

/** The title cell: drawn, or read to assistive technology only in a window too short for the whole bar (DS-34: a variant). */
const titleCell = cva(TITLE_CELL, {
  variants: { readOnly: { true: "sr-only", false: "" } },
  defaultVariants: { readOnly: false },
});

/**
 * The top bar of a sheet and a dialog (US-QS-32, SG-SHEET-04, DS-62, DS-66): "Abbrechen" or the close control at the
 * leading edge, the title between, the confirming action at the trailing edge, and the status line of the action right
 * under them. It is outside the scroll region, so the confirming action is always in view; there is no footer. The three
 * places a form draws into are `bar.refs` (`useBarHost`); an empty place takes no room.
 */
export function TopBar(props: TopBarProps) {
  const barRef = React.useRef<HTMLDivElement>(null);
  const titleRef = React.useRef<HTMLElement>(null);
  useTitleFit(barRef, titleRef, props.readOnlyTitle === true);
  return (
    <div className={cn("flex min-w-0 flex-col", props.className)}>
      <div ref={barRef} data-top-bar="" data-title="between" className={BAR}>
        <div data-top-bar-leading="" className={LEADING}>
          {props.bar.active ? null : props.exit}
          <div ref={props.bar.refs.leading} className="contents" />
        </div>
        <Slot ref={titleRef} className={titleCell({ readOnly: props.readOnlyTitle === true })}>
          {props.title}
        </Slot>
        <div data-top-bar-trailing="" className={TRAILING}>
          <div ref={props.bar.refs.trailing} className="contents" />
        </div>
      </div>
      <div
        ref={props.bar.refs.status}
        data-top-bar-status=""
        className="flex flex-col empty:hidden [&>:not(:empty)]:mt-2"
      />
    </div>
  );
}
