import type { Decorator } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { must } from "@/shared/testing/story-frame/story-play";
import { PaneRegion } from "@/shared/patterns/responsive/layer-sheet/layer-host/layer-pane/pane-region/pane-region";
import { OBJECT_GROUP } from "../group-classes";
import { GroupedRow } from "../grouped-list";
import type { SectionGroup } from "./group-section/group-section";

// The parts that the stories of the grouped sections share (US-QS-15, SG-LIST-06): the groups and the frame of a screen.
export const plants = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${prefix} ${i + 1}`);

export const group = (
  key: string,
  label: string,
  items: string[],
  more: Partial<SectionGroup<string>> = {},
): SectionGroup<string> => ({ key, label, items, countText: `${items.length} Pflanzen`, ...more });

export const GROUPS = [
  group("a", "Flur", plants("Efeu", 3)),
  group("b", "Küche", plants("Basilikum", 4)),
  group("c", "Wohnzimmer", plants("Monstera", 6)),
  group("d", "Standort unbekannt", plants("Ficus", 3)),
];

/** The name of the frame, story data like the group names; it differs from the list's own name (`label` of `ARGS`). */
const FRAME_NAME = "Pflanzen nach Standort";

/**
 * The frame of the story: a box of fixed height, marked as the scroll region a sheet body is (DS-61), so the sections scroll in it.
 * The story rows are plain text, so the frame itself is the tab stop and a named region (WCAG 2.1.1, axe `scrollable-region-focusable`);
 * the rows of a real page are links or buttons, which give the keyboard its access.
 */
export const inFrame: Decorator = (Story) => (
  <MemoryRouter>
    <PaneRegion
      tabIndex={0}
      role="region"
      aria-label={FRAME_NAME}
      className="flex h-[360px] w-full flex-col bg-background p-4"
    >
      <Story />
    </PaneRegion>
  </MemoryRouter>
);

/** The list of the stories: object rows in the group look of the plants. */
export const LIST = {
  listLabel: "Pflanzen",
  pageSize: 10,
  listClassName: OBJECT_GROUP,
  getKey: (item: string) => item,
  renderItem: (item: string) => <GroupedRow bare variant="object" title={item} />,
};

/** The arguments every story starts from. */
export const ARGS = {
  label: "Pflanzen",
  groups: GROUPS,
  list: LIST,
};

export const sectionsOf = (canvas: HTMLElement) =>
  Array.from(canvas.querySelectorAll<HTMLElement>("section[data-group-key]"));

export const regionOf = (canvas: HTMLElement): HTMLElement =>
  must(canvas.querySelector<HTMLElement>("[data-scroll-region]"), "the scroll region");
