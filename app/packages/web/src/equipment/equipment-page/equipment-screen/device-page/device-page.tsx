import type { ReactNode } from "react";
import { LampDesk } from "lucide-react";
import { zoneLabel } from "@pflanzendex/core";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import type { PageBack } from "@/shared/patterns/navigation/page-header/header-row/header-row";
import { COLLECTION_DEVICES_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import type { EquipmentData, EquipmentRow } from "../../../equipment-api";
import table from "../../../equipment.de.json";
import type { useLampActions } from "../../lamp-actions/lamp-actions";
import { ItemCard } from "../item-card/item-card";
import { EDIT_LAYER } from "../tiles/equipment-tiles/equipment-tiles";
import type { useDelete } from "../use-change/use-delete";
import type { useUpdate } from "../use-change/use-update";
import { deviceActions } from "./device-actions/device-actions";
import { EditLayer } from "./edit-layer/edit-layer";

const t = texts(table);
type Lamps = ReturnType<typeof useLampActions>;

/**
 * The page of a device that is not there any more (deleted, or an address that names none): a way back to the list (P-09).
 * It shows the outcome of the last write, so a refused deletion does not vanish without a word (P-10).
 */
function GoneDevice({ back, outcome }: { back: PageBack; outcome: ReactNode }) {
  return (
    <FullView title={t("device.title")} back={back}>
      {outcome}
      <EmptyState
        icon={LampDesk}
        title={t("device.gone.title")}
        description={t("device.gone.description")}
        action={{ label: t("device.gone.action"), to: COLLECTION_DEVICES_PATH, replace: true }}
        level={2}
      />
    </FullView>
  );
}

/** The device with its card and its two actions; the form of "Bearbeiten" is the layer above it (`?sheet=edit`). */
function Device(props: {
  item: EquipmentRow;
  index: number;
  data: EquipmentData;
  lamps: Lamps;
  update: ReturnType<typeof useUpdate>;
  del: ReturnType<typeof useDelete>;
  outcome: ReactNode;
  back: { label: string; onBack: () => void };
}) {
  const { item, data, back } = props;
  const { openLayer } = useLayer(EDIT_LAYER);
  const zone = data.zones.zones.find((z) => z.zoneId === item.lightZoneId);
  // The row waits in the list for the undo; the page goes back to it at once (SG-FEED-03).
  const remove = () => {
    props.del.remove(item, props.index);
    back.onBack();
  };
  return (
    <>
      <FullView
        title={item.name}
        back={back}
        actions={deviceActions({ onEdit: openLayer, onDelete: remove })}
      >
        {props.outcome}
        <ItemCard
          item={item}
          zone={zone ? zoneLabel(zone.name) : undefined}
          maintenance={props.lamps.maintenance}
          supply={props.lamps.supply}
          sharing={props.lamps.sharing}
        />
      </FullView>
      <EditLayer item={item} zones={data.zones.zones} update={props.update} />
    </>
  );
}

/**
 * The page of one device, `/collection/device/<id>` (US-EQU-01, US-QS-32, HIG object details): a pushed page with its way back
 * to the list "Geräte". Its bar holds "Bearbeiten", which opens the form of the record as the layer `?sheet=edit` (Back from the form
 * lands here), and the menu "Mehr" with "Gerät löschen". A deleted device leaves the page for the list, where its row waits for
 * the undo. `data` is the list without the devices that wait for their deletion.
 */
export function DevicePage(props: {
  id: string;
  data: EquipmentData;
  lamps: Lamps;
  update: ReturnType<typeof useUpdate>;
  del: ReturnType<typeof useDelete>;
  /** The refusal of a write on this page (P-10, F-0160). */
  outcome: ReactNode;
}) {
  const parent = useParentBack("collection", "device");
  const back = { label: parent.label, onBack: parent.onBack };
  const index = props.data.items.findIndex((i) => i.id === props.id);
  const item = props.data.items[index];
  if (!item) return <GoneDevice back={back} outcome={props.outcome} />;
  return <Device {...props} item={item} index={index} back={back} />;
}
