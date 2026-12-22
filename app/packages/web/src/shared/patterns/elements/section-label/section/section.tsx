import { useId, type ReactNode } from "react";
import { SectionLabel } from "../section-label";

/**
 * A section of a page that is not a list (US-QS-15, SG-HEAD-03, SG-SHAPE-07, issue 3121): the heading (level 2) and the
 * content, 8 px apart, and the section is named by its heading. Several parts of the content go into a `Stack`; a list
 * section is a `GroupedList`. A page passes no distance and no class.
 */
export function Section(props: { label: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <SectionLabel id={id}>{props.label}</SectionLabel>
      {props.children}
    </section>
  );
}
