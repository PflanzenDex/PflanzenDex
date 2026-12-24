import { useRef, type ReactNode } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  PageHeader,
  type PageActions,
} from "../../../../shared/patterns/navigation/page-header/page-header";
import {
  SegmentedControl,
  type SegmentedOption,
} from "../../../../shared/patterns/elements/segmented-control/segmented-control";
import { useTitleClearance } from "./use-title-clearance";
import table from "./sammlung-header.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/**
 * The title area of the destination "Sammlung" (US-QS-14, US-QS-32) and, 8 px under its switch, the `body`: the one main
 * heading, in the top bar below `lg`, then the switch between the views. Nothing stands between them, so the switch keeps
 * its place from the first paint on (SG-STATE-02, issue 3070); the count of a list stands in the list's own heading. The
 * name stays the same in every mode; the selected segment names the mode (SG-HEAD-01). Takes data and callbacks only
 * (DS-44).
 */
export function SammlungHeader<V extends string>(
  props: ControlsProps<V> & {
    /** The destination title; the default is the Sammlung. */
    title?: string;
    /** A control beside the heading, e.g. the opener of the layer "Ansicht" (US-QS-19); it goes into the bar below `lg`. */
    action?: ReactNode;
    /** Up to two trailing actions of a list page, "+" last (SG-HEAD-05, US-WUN-03); they replace `action`. */
    actions?: PageActions;
    /** The list or the cards of the chosen view. */
    body?: ReactNode;
    /** The shown mode has its own title area (a form, the measure view): only the body stands, and it keeps its state. */
    bare?: boolean;
  },
) {
  return (
    <>
      {props.bare ? null : (
        <TitleRow
          title={props.title ?? t("title")}
          {...(props.actions ? { actions: props.actions } : {})}
          {...(props.action ? { action: props.action } : {})}
        />
      )}
      <Stack dense fill>
        {props.bare ? null : <Controls {...props} />}
        {props.body}
      </Stack>
    </>
  );
}

function TitleRow(props: { title: string; actions?: PageActions; action?: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  useTitleClearance(row);
  return (
    /* From `lg` only the title row sticks (owner decision, round 8: the title stays, the controls scroll). The row is a direct
       child of the column that holds the list, so it sticks for the whole list (SG-LIST-02). Below `lg` the row is in the top
       bar and this wrapper is empty, so it adds no space there. The room under the text is padding, not a margin: the surface
       of the stuck row covers it, so no row of the list shows in the gap (issue 2797); the group headings of the list stick
       below the row by its height (`useTitleClearance`). The row lies one layer above those headings (`z-20`, they are
       `z-10`): it is a stacking context, so the panel of the menu "Ansicht" in it is only as high as the row. */
    <div
      ref={row}
      data-title-row=""
      className="lg:sticky lg:top-0 lg:z-20 lg:bg-background lg:pb-1.5"
    >
      <PageHeader large sticky={false} {...props} />
    </div>
  );
}

type ControlsProps<V extends string> = {
  view: V;
  options: readonly SegmentedOption<V>[];
  onChoose: (v: V) => void;
  /** The name of the switch; the default is the Sammlung. */
  switchLabel?: string;
  /** A second control that belongs to the chosen view, e.g. the arrangement of the species. */
  children?: ReactNode;
};

function Controls<V extends string>(props: ControlsProps<V>) {
  return (
    <>
      <SegmentedControl
        label={props.switchLabel ?? t("switchLabel")}
        options={props.options}
        value={props.view}
        onChange={props.onChoose}
      />
      {props.children}
    </>
  );
}
