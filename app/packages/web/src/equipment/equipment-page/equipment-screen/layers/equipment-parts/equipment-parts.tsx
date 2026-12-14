import { zoneLabel } from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import { kindFill } from "../../../../equipment-form/kind-fill";
import type { EquipmentFill } from "../../../../equipment-form/equipment-form";
import type { EquipmentData, EquipmentRow } from "../../../../equipment-api";
import { LampLightView } from "../../../../lamp-light/lamp-light";
import { CostsView } from "../../../../overviews/costs-view/costs-view";
import { SensorsView } from "../../../../overviews/sensors-view/sensors-view";
import { ZonesView } from "../../../../overviews/zones-view/zones-view";
import type { useLampActions } from "../../../lamp-actions/lamp-actions";
import { ItemRow } from "../../item-layer/item-layer";
import type { useDelete } from "../../use-change/use-delete";
import table from "../../../../equipment.de.json";

const t = texts(table);

/**
 * Rows per page of the list of what I own (starting value, assumption; the page size from the free height is issue 1029).
 * Five object rows of 76 px and the page bar fit the layer at 360 x 640 px (one-screen, US-QS-22, US-QS-32).
 */
const ITEMS_PER_PAGE = 5;

export type Lamps = ReturnType<typeof useLampActions>;
export type Delete = ReturnType<typeof useDelete>;
export type Fill = (prefill: EquipmentFill, from: HTMLElement) => void;

/**
 * A part with nothing recorded says so in one line and offers the step it asks for as one tinted action (US-QS-32,
 * SG-STATE-01, P-09): the action opens "Neues Gerät" with the kind, and for a lamp the zone, already set.
 */
function Nothing(props: { text: string; action: string; fill: Fill; type: EquipmentFill["type"] }) {
  return (
    <EmptySection
      text={props.text}
      action={{
        label: props.action,
        onClick: (event) => props.fill(kindFill(props.type), event.currentTarget),
      }}
    />
  );
}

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

export function Items(props: { data: EquipmentData; del: Delete; fill: Fill }) {
  const { data, del } = props;
  // The row's meta line joins the zone with " · ", so the cutting light reads "Zone 1 (Stecklingslicht)" (US-QS-32).
  const zoneNames = new Map(
    data.zones.zones.map((z) => [z.zoneId, zoneLabel(z.name, { inLine: true })]),
  );
  const rows = placeHeld(data.items, del.held, (item) => item.id);
  if (rows.length === 0)
    return (
      <Nothing
        text={t("items.none.line")}
        action={t("items.none.action")}
        fill={props.fill}
        type=""
      />
    );
  return (
    <ScrollEntries
      items={rows}
      pageSize={ITEMS_PER_PAGE}
      label={t("items.label")}
      listClassName={OBJECT_GROUP}
      getKey={(item) => item.id}
      renderItem={(item) => {
        const held = del.held.find((h) => h.key === item.id);
        return held ? (
          <DeletedRow item={item} result={held.result} onUndo={() => del.undo(item.id)} />
        ) : (
          <ItemRow item={item} zone={zoneNames.get(item.lightZoneId ?? "")} />
        );
      }}
    />
  );
}

export function CostsPart({ data, fill }: { data: EquipmentData; fill: Fill }) {
  if (data.items.length > 0) return <CostsView items={data.items} />;
  return (
    <Nothing
      text={t("costs.none.description")}
      action={t("items.none.action")}
      fill={fill}
      type=""
    />
  );
}

export function LampsPart({
  data,
  lamps,
  fill,
}: {
  data: EquipmentData;
  lamps: Lamps;
  fill: Fill;
}) {
  const none =
    data.zones.zones.length === 0 &&
    data.zones.unassigned.length === 0 &&
    data.light.lamps.length === 0;
  return (
    <>
      <ZonesView view={data.zones} actions={lamps.actions} fill={fill} />
      <LampLightView view={data.light} actions={lamps.light} />
      {none ? (
        <Nothing
          text={t("lamps.none.line")}
          action={t("lamps.none.action")}
          fill={fill}
          type="Lamp"
        />
      ) : null}
    </>
  );
}

export function SensorsPart({
  data,
  lamps,
  fill,
}: {
  data: EquipmentData;
  lamps: Lamps;
  fill: Fill;
}) {
  if (data.sensors.sensors.length > 0)
    return <SensorsView view={data.sensors} actions={lamps.sensors} />;
  return (
    <Nothing
      text={t("sensors.none.line")}
      action={t("sensors.none.action")}
      fill={fill}
      type="Sensor"
    />
  );
}
