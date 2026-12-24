import { useImperativeHandle, useState, type Ref } from "react";
import { useSearchParams } from "react-router";
import { LampDesk } from "lucide-react";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  ReportCount,
  type ReportActions,
} from "@/shared/patterns/navigation/page-header/add-action/add-action";
import type { ApiError } from "../../../../shared/data";
import type { EquipmentData } from "../../../equipment-api";
import table from "../../../equipment.de.json";
import { useLampActions } from "../../lamp-actions/lamp-actions";
import { LampOutcome } from "../../lamp-actions/lamp-outcome/lamp-outcome";
import { useWishActions } from "../../../overviews/wishes-view/use-wish-actions";
import { useRecord } from "../use-record/use-record";
import { NEW_LAYER } from "../tiles/equipment-tiles/equipment-tiles";
import { DevicePage } from "../device-page/device-page";
import { DevicesPage } from "../devices-page/devices-page";
import { useDelete } from "../use-change/use-delete";
import { useUpdate } from "../use-change/use-update";
import { withoutHidden } from "../use-change/live-data";
import { EquipmentLayers } from "../layers/equipment-layers/equipment-layers";
import { EquipmentTiles } from "../tiles/equipment-tiles/equipment-tiles";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useDevicesPage } from "@/shared/patterns/navigation/pushed-page/pushed-page";

const t = texts(table);
type Token = () => Promise<string | undefined>;
export type Host = { onActions?: ReportActions };
/** How the "+" of the bar opens the form of a new device (SG-HEAD-05): the screen offers it once its list is there. */
export type Opener = { open: (from: HTMLElement) => void };

/**
 * A refusal belongs to the layer it happened in: it is gone for good when that layer closes or another one opens, so it never
 * stands in a later sheet, on the page behind or when the same layer is opened again (F-0160, P-10). A new refusal is told by
 * `failures`, not by the error object: a repeated refusal can be the same object. A refusal born in the layer `from` is the
 * one of its write that runs while that layer closes (the wish marked bought after the saved device, US-EQU-08): it moves to
 * the layer the keeper lands on and is gone from there on like any other.
 */
function useRefusalOf(
  error: ApiError | null,
  failures: number,
  sheet: string | null,
  from?: string,
) {
  const [born, setBorn] = useState({ failures, sheet, gone: false });
  if (born.failures !== failures) setBorn({ failures, sheet, gone: false });
  else if (!born.gone && born.sheet !== sheet)
    setBorn(born.sheet === from ? { ...born, sheet } : { ...born, gone: true });
  return born.failures === failures && !born.gone ? error : null;
}

/**
 * Hooks of the equipment writes of the page: the recording, the change, the held deletion and the lamp and wish actions
 * (US-QS-22, US-QS-32). A refusal of a write belongs to the layer it happened in (F-0160).
 */
function useEquipmentWrites(props: {
  data: EquipmentData;
  api: string;
  token: Token;
  onWritten: () => void;
}) {
  const record = useRecord(props.api, props.token, props.onWritten);
  const update = useUpdate(props.api, props.token, props.onWritten);
  const del = useDelete(props.api, props.token, props.onWritten, props.data.items);
  const sheet = useSearchParams()[0].get("sheet");
  const lamps = useLampActions(props.api, props.token, props.onWritten, props.data.sharing);
  // "Gekauft" opens the form with the prefill of the wish row and writes nothing (US-EQU-08, issue 1977).
  const wishes = useWishActions(props.api, props.token, props.onWritten, (prefill, wish) =>
    record.fill(prefill, undefined, wish),
  );
  const lampError = useRefusalOf(lamps.error, lamps.failures, sheet);
  const wishError = useRefusalOf(wishes.error, wishes.failures, sheet);
  const boughtError = useRefusalOf(record.bought.error, record.bought.failures, sheet, NEW_LAYER);
  const deleteError = useRefusalOf(del.error, del.failures, sheet);
  const outcome = (
    <>
      <LampOutcome error={lampError} />
      <LampOutcome error={wishError} />
      <LampOutcome error={boughtError} lead={t("wishes.boughtFailed")} />
      <LampOutcome error={deleteError} />
    </>
  );
  return { record, update, del, sheet, lamps, wishes, outcome };
}

/** The rows of the records that wait for the end of their undo window, on the page when no layer covers it (SG-FEED-03). */
function HeldRows({ del }: { del: ReturnType<typeof useDelete> }) {
  return (
    <>
      {del.held.map((held) => (
        <UndoRow
          key={held.key}
          result={held.result}
          subject={t("item.deleteUndoSubject", { name: held.item.name })}
          onUndo={() => del.undo(held.key)}
        />
      ))}
    </>
  );
}

/** Without a device the page is its empty state with the one action (Q-74); with devices the action is the "+" of the bar. */
function NoDevice(props: { host: Host | undefined; onOpen: (from: HTMLElement) => void }) {
  return (
    <EmptyState
      level={props.host ? 3 : 2}
      icon={LampDesk}
      title={t("items.none.title")}
      description={t("items.none.description")}
      action={{ label: t("items.none.action"), onClick: (e) => props.onOpen(e.currentTarget) }}
    />
  );
}

/**
 * The equipment on one screen (US-QS-22): the tiles with their counts; the one primary action "Gerät erfassen" is the "+"
 * of the bar (SG-HEAD-05), which the screen opens through `opener` and whose list it counts with `onCount`. A
 * write shows at its row or control and is announced (SG-FEED-01, F-0160); only a refusal is shown, in its layer.
 * "Gekauft" on an equipment wish fills the form and opens it (US-EQU-08). Until the first device the page is its empty state
 * (Q-74, US-QS-32); a deleted device leaves every list and count at once and stays in its row for the undo (SG-FEED-03).
 * The page of a device (`device`, US-EQU-01) and the page of the list (`/collection/devices`) replace the screen but not its
 * hooks, so a deletion that waits for its undo stays held on the way between them.
 */
export function EquipmentBody(props: {
  data: EquipmentData;
  api: string;
  token: Token;
  onWritten: () => void;
  host: Host | undefined;
  /** The id of the device whose page the address names, `null` for the screen itself. */
  device: string | null;
  opener: Ref<Opener>;
  onCount: (count: number | null) => void;
}) {
  const { record, update, del, sheet, lamps, wishes, outcome } = useEquipmentWrites(props);
  const data = withoutHidden(props.data, del.hidden);
  const wishCount =
    data.wishes.open.length + data.wishes.bought.length + data.wishes.discarded.length;
  const none = data.items.length === 0;
  const list = useDevicesPage();
  useImperativeHandle(props.opener, () => ({ open: record.openLayer }));
  if (props.device !== null)
    return (
      <DevicePage
        id={props.device}
        data={data}
        lamps={lamps}
        update={update}
        del={del}
        outcome={outcome}
      />
    );
  if (list)
    return (
      <>
        <ReportCount count={data.items.length} onChange={props.onCount} />
        <DevicesPage data={data} del={del} record={record} outcome={outcome} />
      </>
    );
  return (
    <Stack>
      <ReportCount count={data.items.length} onChange={props.onCount} />
      {sheet === null ? outcome : null}
      {sheet === null ? <HeldRows del={del} /> : null}
      {none ? <NoDevice host={props.host} onOpen={record.openLayer} /> : null}
      {none && wishCount === 0 ? null : <EquipmentTiles data={data} />}
      <EquipmentLayers
        data={data}
        lamps={lamps}
        wishes={wishes}
        record={record}
        fill={record.fill}
        outcome={outcome}
      />
    </Stack>
  );
}
