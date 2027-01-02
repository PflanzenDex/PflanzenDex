import { useImperativeHandle, type ReactNode, type Ref } from "react";
import { LampDesk } from "lucide-react";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  ReportCount,
  type ReportActions,
} from "@/shared/patterns/navigation/page-header/add-action/add-action";
import type { EquipmentData } from "../../../equipment-api";
import table from "../../../equipment.de.json";
import { SUBSTRATE_ADD_LAYER } from "../../../overviews/substrate-view/add-layer/add-layer";
import { NEW_WISH_LAYER } from "../../../overviews/wishes-view/wishes-view";
import type { useRecord } from "../use-record/use-record";
import { DevicePage } from "../device-page/device-page";
import { DevicesPage } from "../devices-page/devices-page";
import type { useDelete } from "../use-change/use-delete";
import { withoutHidden } from "../use-change/live-data";
import { useEquipmentWrites } from "./use-equipment-writes/use-equipment-writes";
import { NewLayer } from "../layers/equipment-layers/equipment-layers";
import { PartPage, SUBSTRATE_PART, type EquipmentPart } from "../part-page/part-page";
import { EquipmentTiles, SubstrateOnly } from "../tiles/equipment-tiles/equipment-tiles";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useDevicesPage } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";

const t = texts(table);
type Token = () => Promise<string | undefined>;
export type Host = { onActions?: ReportActions };
/** How the "+" of the bar opens the form of a new device (SG-HEAD-05): the screen offers it once its list is there. */
export type Opener = { open: (from: HTMLElement) => void };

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

/** The screen itself: the rows with their counts, or the empty state until the first device (Q-74). */
function Screen(props: {
  data: EquipmentData;
  host: Host | undefined;
  record: ReturnType<typeof useRecord>;
  del: ReturnType<typeof useDelete>;
  outcome: ReactNode;
  /** No layer covers the screen, so the held deletions show here. */
  held: boolean;
}) {
  const { data, record } = props;
  const { open, bought, discarded } = data.wishes;
  const none = data.items.length === 0;
  const empty =
    none &&
    data.substrate.stock.length === 0 &&
    open.length + bought.length + discarded.length === 0;
  return (
    <Stack>
      {props.outcome}
      {props.held ? <HeldRows del={props.del} /> : null}
      {none ? <NoDevice host={props.host} onOpen={record.openLayer} /> : null}
      {/* Substrate is no device: its page is reached also while nothing else is recorded (US-SUB-01). */}
      {empty ? <SubstrateOnly data={data} /> : <EquipmentTiles data={data} />}
      <NewLayer data={data} record={record} />
    </Stack>
  );
}

/** What the "+" of the bar opens: the form of the list that the page shows (SG-HEAD-05). */
function useBarOpener(
  ref: Ref<Opener>,
  part: EquipmentPart | null,
  newDevice: (from: HTMLElement) => void,
) {
  const wishForm = useLayer(NEW_WISH_LAYER);
  const componentForm = useLayer(SUBSTRATE_ADD_LAYER);
  useImperativeHandle(ref, () => ({
    open:
      part === "equipmentWishes"
        ? wishForm.openLayer
        : part === SUBSTRATE_PART
          ? componentForm.openLayer
          : newDevice,
  }));
}

interface BodyProps {
  data: EquipmentData;
  api: string;
  token: Token;
  onWritten: () => void;
  host: Host | undefined;
  /** The id of the device whose page the address names, `null` for the screen itself. */
  device: string | null;
  /** The topic whose page the address names, `null` otherwise. */
  part: EquipmentPart | null;
  opener: Ref<Opener>;
  onCount: (count: number | null) => void;
}

/**
 * The equipment on one screen (US-QS-22): the rows with their counts; the one primary action "Gerät erfassen" is the "+"
 * of the bar (SG-HEAD-05), which the screen opens through `opener` and whose list it counts with `onCount`. A
 * write shows at its row or control and is announced (SG-FEED-01, F-0160); only a refusal is shown, in its layer.
 * "Gekauft" on an equipment wish fills the form and opens it (US-EQU-08). Until the first device the page is its empty state
 * (Q-74, US-QS-32); a deleted device leaves every list and count at once and stays in its row for the undo (SG-FEED-03).
 * The page of a device (`device`, US-EQU-01), the page of the list (`/collection/devices`) and the page of a topic (`part`,
 * `/collection/costs` and so on) replace the screen but not its hooks, so a deletion that waits for its undo stays held on
 * the way between them.
 */
export function EquipmentBody(props: BodyProps) {
  const { record, update, del, sheet, lamps, wishes, substrate, outcome } =
    useEquipmentWrites(props);
  const data = withoutHidden(props.data, del.hidden);
  const list = useDevicesPage();
  useBarOpener(props.opener, props.part, record.openLayer);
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
  if (props.part !== null)
    return (
      <>
        {/* The wishes and the substrate have an add action among the topics: the count is that of their list (SG-LIST-02). */}
        <ReportCount
          count={(props.part === SUBSTRATE_PART ? data.substrate.stock : data.wishes.open).length}
          onChange={props.onCount}
        />
        <PartPage
          part={props.part}
          data={data}
          lamps={lamps}
          wishes={wishes}
          substrate={substrate}
          record={record}
          outcome={sheet === null ? outcome : null}
        />
      </>
    );
  return (
    <>
      <ReportCount count={data.items.length} onChange={props.onCount} />
      <Screen
        data={data}
        host={props.host}
        record={record}
        del={del}
        outcome={sheet === null ? outcome : null}
        held={sheet === null}
      />
    </>
  );
}
