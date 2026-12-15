import { useRef, type ReactNode } from "react";
import {
  countOf,
  GroupSection,
  SectionsContext,
  type SectionGroup,
  type SectionList,
} from "./group-section/group-section";
import { useStickyFit } from "./use-sticky-fit";

export type { SectionGroup, SectionList } from "./group-section/group-section";
export { GroupSection } from "./group-section/group-section";

/**
 * A grouped list: every group is a section of one scrolling list, with a real heading and its count (SG-LIST-06, SG-LIST-08;
 * owner decision 2026-11-22, issue 2419). There are no jump chips above it (SG-LIST-06, issue 2784): the sections follow one
 * another and the sticky heading names the group that passes. The headings are sticky while their group passes, one at a
 * time, each pushed out by the next (`useStickyFit`: not when a heading would cover more than a third of the region). On a page
 * (`in="page"`) the sections flow in the page, and the page is the one scroll view (SG-LIST-02); in a layer
 * (`in="layer"`) the layer's body is the region. A fixed set of groups lists every group, an empty one as its quiet line (`SectionGroup.empty`); an open set
 * lists only groups with entries; the group of an unknown value stands last (the callers order the groups). The last
 * section ends the whole list with "Das waren alle n" when every entry is there. `children` replace the sections of
 * `groups` where a group loads itself (the plants of a location); `groups` still give the count of the end marker.
 */
export function GroupSections<T>(props: {
  /** Accessible name of the list of a page (German). */
  label: string;
  groups: readonly SectionGroup<T>[];
  list: SectionList<T>;
  /** The heading level of the groups: 2 below the page's h1, 3 or 4 inside a layer (SG-HEAD-03). */
  level?: 2 | 3 | 4;
  in?: "page" | "layer";
  /** `false` where the count of the entries is not what the headings count (the sections of an achievement group): no end marker. */
  endMarker?: boolean;
  children?: ReactNode;
}) {
  const { groups } = props;
  const surface = props.in ?? "page";
  const box = useRef<HTMLDivElement>(null);
  useStickyFit(box, groups.length);
  const total = groups.reduce((n, g) => n + countOf(g), 0);
  const shared = {
    list: props.list as SectionList<never>,
    level: props.level ?? 2,
    sticky: surface,
  };
  const sections = (
    <SectionsContext value={shared}>
      <div ref={box} data-sticky="on" className="group/sections flex min-w-0 flex-col gap-6">
        {props.children ??
          groups.map((g, i) => (
            <GroupSection
              key={g.key}
              group={g}
              end={props.endMarker !== false && i === groups.length - 1 ? total : false}
            />
          ))}
      </div>
    </SectionsContext>
  );
  return surface === "page" ? (
    <section aria-label={props.label} className="flex min-w-0 flex-col gap-2">
      {sections}
    </section>
  ) : (
    <div className="flex min-w-0 flex-col gap-3">{sections}</div>
  );
}
