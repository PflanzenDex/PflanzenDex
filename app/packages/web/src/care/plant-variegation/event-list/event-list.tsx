import type { VariegationEventRow } from "@pflanzendex/core";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { ROW_GROUP } from "@/shared/lists/grouped-list/row-classes";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../plant-variegation.de.json";
import { EventRow, type RowActions } from "./event-row/event-row";

const t = texts(table);

/** Entries per page (starting value, assumption): the tab sits under its switch and its button, a photo is the tall part. */
const PAGE_SIZE = 2;

/**
 * The events of a plant, newest first (the server sorts), as one group of rows (US-VAR-07). `actions` is left out where the
 * history is read only. One line stands where nothing is logged; where the plant takes events, the button above it is the
 * next step (P-09).
 */
export function EventList(props: {
  events: readonly VariegationEventRow[];
  access: PhotoAccess;
  specimenId: string;
  actions?: RowActions | undefined;
}) {
  if (props.events.length === 0) return <EmptySection text={t("empty")} />;
  return (
    // "Entfernen" writes at once after its question (US-QS-30): offline the frame's note is the visible reason, the one
    // line here is for assistive technology.
    <NetworkSlot visible={false} reason={props.actions ? undefined : null}>
      <ScrollEntries
        items={props.events}
        pageSize={PAGE_SIZE}
        label={t("list")}
        getKey={(event) => event.id}
        listClassName={ROW_GROUP}
        renderItem={(event) => (
          <EventRow
            row={event}
            access={props.access}
            specimenId={props.specimenId}
            actions={props.actions}
          />
        )}
      />
    </NetworkSlot>
  );
}
