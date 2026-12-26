import { zoneLabel } from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { texts } from "@/shared/lib/text-rules/texts";
import type { EquipmentData, EquipmentRow } from "../../../../equipment-api";
import { ItemRow } from "../item-row/item-row";
import type { useDelete } from "../../use-change/use-delete";
import table from "../../../../equipment.de.json";

const t = texts(table);

/** The step of the list (starting value, assumption); every record is here already, so all of them show (SG-LIST-01). */
const ITEMS_PER_PAGE = 5;

/** The row of a deleted record: it keeps its place for the undo window, then the list closes up (SG-FEED-03, US-QS-32). */
function DeletedRow(props: { item: EquipmentRow; result: string; onUndo: () => void }) {
  return (
    <div className="flex min-h-11 items-center px-4 py-3">
      <UndoRow
        result={props.result}
        subject={t("item.deleteUndoSubject", { name: props.item.name })}
        onUndo={props.onUndo}
      />
    </div>
  );
}

/**
 * A list of records as object rows: the list "Geräte" and its filtered state "Ohne Preis" (US-EQU-01, US-EQU-09, US-QS-32).
 * A record whose deletion waits for its undo keeps its place as the undo row.
 */
export function DeviceList(props: {
  rows: readonly EquipmentRow[];
  zones: EquipmentData["zones"]["zones"];
  del: ReturnType<typeof useDelete>;
  label: string;
}) {
  // The row's meta line joins the zone with " · ", so the cutting light reads "Zone 1 (Stecklingslicht)" (US-QS-32).
  const zoneNames = new Map(
    props.zones.map((z) => [z.zoneId, zoneLabel(z.name, { inLine: true })]),
  );
  return (
    <ScrollEntries
      items={props.rows}
      pageSize={ITEMS_PER_PAGE}
      label={props.label}
      listClassName={OBJECT_GROUP}
      getKey={(item) => item.id}
      renderItem={(item) => {
        const held = props.del.held.find((h) => h.key === item.id);
        return held ? (
          <DeletedRow item={item} result={held.result} onUndo={() => props.del.undo(item.id)} />
        ) : (
          <ItemRow item={item} zone={zoneNames.get(item.lightZoneId ?? "")} />
        );
      }}
    />
  );
}
