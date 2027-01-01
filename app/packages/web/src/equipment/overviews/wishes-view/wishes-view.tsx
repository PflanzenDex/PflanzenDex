import { useState } from "react";
import { WISH_STATUS_BOUGHT } from "@pflanzendex/core";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { layerOpenerId } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { SectionSwipe } from "@/shared/patterns/elements/side-swipe/section-swipe/section-swipe";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../equipment.de.json";
import type { EquipmentWishList } from "./wishes-api";
import type { WishActions } from "./use-wish-actions";
import { WishRow } from "./wish-row/wish-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/** The layer with the form of a new equipment wish (`?sheet=new-equipment-wish`, issue 1154). */
export const NEW_WISH_LAYER = "new-equipment-wish";

type Group = "open" | "bought" | "discarded";
const GROUPS: readonly Group[] = ["open", "bought", "discarded"];
/** Wishes per page until the layout measures the free height (starting value, assumption; issue 1154). */
const PAGE_SIZE = 2;

/**
 * A group without a wish says so in one line. "Offen" also offers the form there (SG-STATE-01, US-QS-32, issue 1942); the
 * button carries the id of the form's opener, so the focus finds the way back to it.
 */
function NoWishes(props: { group: Group }) {
  const { openLayer } = useLayer(NEW_WISH_LAYER);
  if (props.group !== "open")
    return (
      <EmptySection
        text={t(
          props.group === WISH_STATUS_BOUGHT ? "wishes.empty.bought" : "wishes.empty.discarded",
        )}
      />
    );
  return (
    <EmptySection
      text={t("wishes.none")}
      action={{
        id: layerOpenerId(NEW_WISH_LAYER),
        label: t("wishes.create"),
        onClick: (event) => openLayer(event.currentTarget),
      }}
    />
  );
}

/**
 * The equipment wishes (US-EQU-08): wishes of type equipment next to the plant wishes, counted apart from them, so the
 * buffer and the zone hints of the plants stay as they are. "Gekauft" opens the equipment form with name, product id,
 * type and price filled in; a missing price stays unknown (P-08). A segment shows one group, in pages; the view is as
 * high as its content, so the page scrolls and the rows below the first stay reachable (US-QS-32, issue 1940). The form is
 * a layer of its own (issue 1154); the page offers it with the "+" of its bar, an empty group of open wishes in its place
 * (SG-LIST-02). The page title names the view, so it has no heading of its own (SG-BASE-01).
 */
export function WishesView(props: { wishes: EquipmentWishList; actions: WishActions }) {
  const { wishes, actions } = props;
  const [group, setGroup] = useState<Group>("open");
  // A wish in its undo window keeps its row; one whose discard is sent leaves the list before the reload (SG-FEED-03).
  const open = wishes.open.filter((w) => !actions.hidden.has(w.id) || actions.held.has(w.id));
  const items = group === "open" ? open : wishes[group];
  const count = (g: Group) =>
    g === "open" ? open.filter((w) => !actions.held.has(w.id)).length : wishes[g].length;
  return (
    <div className="min-w-0">
      <Stack>
        <SegmentedControl
          label={t("wishes.groups")}
          options={GROUPS.map((g) => ({
            value: g,
            label: t(`wishes.group.${g}`, { count: count(g) }),
            shortLabel: t(`wishes.group.${g}.short`),
          }))}
          value={group}
          onChange={setGroup}
        />
        <SectionSwipe>
          {items.length === 0 ? (
            <NoWishes group={group} />
          ) : (
            <ScrollEntries
              items={items}
              pageSize={PAGE_SIZE}
              listClassName={OBJECT_GROUP}
              label={t(`wishes.list.${group}`)}
              resetKey={group}
              getKey={(w) => w.id}
              renderItem={(w) => (
                <WishRow wish={w} actions={group === "open" ? actions : undefined} />
              )}
            />
          )}
        </SectionSwipe>
      </Stack>
    </div>
  );
}
