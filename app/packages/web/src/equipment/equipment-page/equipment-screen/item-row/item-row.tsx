import { Badge } from "@/shared/ui/badge";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { deviceAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { withUnit } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import type { EquipmentRow } from "../../../equipment-api";
import {
  DEFECTIVE_STATUS,
  LAMP_TYPE,
  POT_TYPE,
  RETIRED_STATUS,
  STATUS_LABELS,
  TYPE_LABELS,
} from "../../../labels";
import table from "../../../equipment.de.json";

const t = texts(table);

/**
 * The trailing badge of a record (US-QS-32, SG-COLOR-04, SG-LIST-03): only a defect has one, the amber warning. A retirement
 * leads the meta line instead (see ItemRow), as plain muted text, so no badge can squeeze the name at a large text size;
 * "Aktiv" is the normal state and shows nothing.
 */
function defectBadge(status: EquipmentRow["status"]) {
  if (status === DEFECTIVE_STATUS)
    return <Badge variant="warning">{STATUS_LABELS.defective}</Badge>;
  return undefined;
}

/**
 * One record as an object row (name, kind, zone or pot size, state); the record opens as a page of its own, `/collection/device/<id>`
 * (US-EQU-01, US-QS-32). The list of the devices is a layer, so by default the link replaces its entry: Back from the page lands
 * on the equipment, not on the layer (SG-NAV-05). The list of the records without a price keeps its entry (`replace` false), so
 * Back returns to it (US-EQU-09). Items have no photo: the drawn placeholder stands in the thumbnail. A retirement leads the
 * meta line ("Ausgemustert · Lampe · …"), so it is never the part that truncates (P-10); a defect is the row's one trailing badge.
 */
export function ItemRow(props: {
  item: EquipmentRow;
  zone: string | undefined;
  replace?: boolean;
}) {
  const { item, zone, replace = true } = props;
  const facts = [
    item.status === RETIRED_STATUS ? STATUS_LABELS.retired : null,
    TYPE_LABELS[item.type],
    item.type === LAMP_TYPE ? (zone ?? t("zone.missing")) : null,
    item.type === POT_TYPE
      ? item.diameterCm === null
        ? t("pot.sizeUnknown")
        : withUnit(item.diameterCm, "cm")
      : null,
  ].filter(Boolean);
  return (
    <ObjectRow
      id={`row-device-${item.id}`}
      to={deviceAddress(item.id)}
      linkState={pushedState()}
      replace={replace}
      title={item.name}
      meta={facts.join(" · ")}
      trailing={defectBadge(item.status)}
    />
  );
}
