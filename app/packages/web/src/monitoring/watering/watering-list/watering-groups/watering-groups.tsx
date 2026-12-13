import { GroupSections } from "@/shared/lists/grouped-list/grouped-sections/grouped-sections";
import type { SectionGroup } from "@/shared/lists/grouped-list/grouped-sections/group-section/group-section";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import type { Held } from "@/shared/feedback/undo-row/use-undo";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import type { WateringPlanRow } from "../../../api/reminders-api";
import type { WaterEntry } from "../use-due-write";
import table from "../watering-list.de.json";
import { WateringRow } from "./watering-row/watering-row";

const ui = texts(table);
const plural = plurals(table);

const GROUPS = ["overdue", "today", "later"] as const;
type GroupKey = (typeof GROUPS)[number];

/** The group of a plant by its next watering against today (WL-2, NFR-08): before today, today, after today. */
export const groupOf = (row: Pick<WateringPlanRow, "inDays">): GroupKey =>
  row.inDays < 0 ? "overdue" : row.inDays === 0 ? "today" : "later";

/**
 * The groups with a plant, in the order of WL-2 (an open set: a group without a plant is not shown). A plant of a write of
 * several plants that is held without a line of its own (`undoable: false`) is left out, and a group with a held plant shows
 * its name without a count, which would be wrong for the 8 seconds of the undo window.
 */
export function groupsOf(
  rows: readonly WateringPlanRow[],
  held: ReadonlyMap<string, Held<WateringPlanRow>>,
): SectionGroup<WateringPlanRow>[] {
  return GROUPS.map((key) => {
    const members = rows.filter((r) => groupOf(r) === key);
    const items = members.filter((r) => held.get(r.specimenId)?.undoable !== false);
    const quiet = members.some((r) => held.has(r.specimenId));
    return {
      key,
      label: ui(`group.${key}`),
      items,
      ...(quiet
        ? { heading: ui(`group.${key}`) }
        : { countText: plural.counted("group.count", items.length) }),
    };
  }).filter((g) => g.items.length > 0);
}

/**
 * The plants of the page "Gießen" in the groups "Überfällig", "Heute" and "Später" (WL-2): one flat list of object rows per
 * group (SG-LIST-03), no end marker (the count of the heading says it), every row with its one button (WL-3, WL-4).
 */
export function WateringGroups(props: {
  rows: readonly WateringPlanRow[];
  held: ReadonlyMap<string, Held<WateringPlanRow>>;
  access: PhotoAccess;
  busy: boolean;
  focusKey: string | null;
  water: (entries: readonly WaterEntry[]) => void;
  undoGroup: (group: string) => void;
  onFocused: () => void;
}) {
  const { rows, held } = props;
  const countOfGroup = (group: string) =>
    [...held.values()].filter((h) => h.group === group).length;
  return (
    <GroupSections
      label={ui("list")}
      level={2}
      in="page"
      endMarker={false}
      groups={groupsOf(rows, held)}
      list={{
        listLabel: ui("list"),
        pageSize: rows.length,
        listClassName: OBJECT_GROUP,
        getKey: (row) => row.specimenId,
        renderItem: (row) => {
          const state = held.get(row.specimenId);
          return (
            <WateringRow
              row={row}
              access={props.access}
              busy={props.busy}
              held={state}
              heldCount={state ? countOfGroup(state.group) : 0}
              focused={props.focusKey === row.specimenId && row.inDays <= 0}
              onWater={() => props.water([{ row, index: rows.indexOf(row) }])}
              onUndo={() => state && props.undoGroup(state.group)}
              onFocused={props.onFocused}
            />
          );
        },
      }}
    />
  );
}
