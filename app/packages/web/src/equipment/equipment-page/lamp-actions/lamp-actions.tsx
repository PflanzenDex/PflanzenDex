import { useRef } from "react";
import { EQUIPMENT_SHARE_FRIENDS } from "@pflanzendex/core";
import { useSay } from "@/shared/platform/announcer/use-say";
import { texts } from "@/shared/lib/text-rules/texts";
import { entityKey, useWriteAction, type KeyScope, type WriteSend } from "../../../shared/data";
import { setEquipmentStatus, setLampZone, type EquipmentStatus } from "../../equipment-api";
import table from "../../equipment.de.json";
import {
  linkAgent,
  markChecked,
  setMaintenance,
  setSensorTarget,
  setSupply,
} from "../../upkeep-api";
import type { SensorActions } from "../../overviews/sensors-view/sensors-view";
import { lightWrites } from "./light-writes";
import type { MaintenanceActions } from "../parts/maintenance/maintenance";
import type { SupplyActions } from "../parts/supply/supply";
import { setEquipmentSharing } from "../parts/sharing/sharing-api";
import type { SharingActions } from "../parts/sharing/sharing";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

type LampRef = { id: string; name: string };

type Write = ReturnType<typeof useWriteAction>;

/**
 * Runs a write that the view of its row says itself, and resolves with whether the server saved it: the row shows the
 * result with its undo and the live region says it once, so the write stays quiet (`hushed`, US-QS-32, SG-FEED-02). A
 * refusal shows as the alert of the layer (P-10).
 */
async function saved(
  write: Write,
  hushed: Hushed,
  change: { send: WriteSend; success: string; scope: KeyScope },
): Promise<boolean> {
  let ok = false;
  await hushed(() =>
    write.run(
      async (t, opts) => {
        const r = await change.send(t, opts);
        ok = r.ok;
        return r;
      },
      change.success,
      change.scope,
    ),
  );
  return ok;
}

/**
 * The writes on a lamp (US-EQU-02): move it to another zone, set its state. The state resolves with whether it was saved;
 * its row shows the result with "Rückgängig" (`ZonesView`, US-QS-32, SG-FEED-03). The undo is the same write with the earlier state.
 */
function zoneWrites(api: string, write: Write, hushed: Hushed) {
  return {
    busy: write.running,
    onZone: (lamp: LampRef, lightZoneId: string) =>
      void write.run(
        (t, opts) => setLampZone(api, t, { id: lamp.id, lightZoneId }, opts),
        ui("writes.lampMoved", { name: lamp.name }),
        entityKey("lamp", lamp.id, `zone:${lightZoneId}`),
      ),
    onStatus: (lamp: LampRef, status: EquipmentStatus) =>
      saved(write, hushed, {
        send: (t, opts) => setEquipmentStatus(api, t, { id: lamp.id, status }, opts),
        success: ui("lamp.stateSaved", { name: lamp.name }),
        scope: entityKey("lamp", lamp.id, `status:${status}`),
      }),
  };
}

/** The writes on the operation of a device (US-EQU-04): the operation data and "checked". */
function maintenanceWrites(api: string, write: Write): MaintenanceActions {
  return {
    busy: write.running,
    onSave: (item, input) =>
      void write.run(
        (t, opts) => setMaintenance(api, t, { id: item.id, input }, opts),
        ui("writes.maintenance", { name: item.name }),
        // Set-state on the operation data (a whole form): the operation only (US-QS-03).
        entityKey("equipment", item.id, "maintenance"),
      ),
    onChecked: (item, checkedOn) =>
      void write.run(
        (t, opts) => markChecked(api, t, { id: item.id, checkedOn }, opts),
        ui("writes.checked", { name: item.name }),
        entityKey("equipment", item.id, `checked:${checkedOn}`),
      ),
  };
}

/**
 * The writes on a consumable (US-EQU-05): its supply and the link of a plant agent. The supply resolves with whether it was
 * saved; the control shows the result with "Rückgängig" (`Supply`, US-QS-32, SG-FEED-03).
 */
function supplyWrites(api: string, write: Write, hushed: Hushed): SupplyActions {
  return {
    busy: write.running,
    onSupply: (item, supply) =>
      saved(write, hushed, {
        send: (t, opts) => setSupply(api, t, { id: item.id, supply }, opts),
        success: ui("supply.saved", { name: item.name }),
        scope: entityKey("equipment", item.id, `supply:${supply}`),
      }),
    onLink: (item, agentLink) =>
      void write.run(
        (t, opts) => linkAgent(api, t, { id: item.id, agentLink }, opts),
        agentLink === null
          ? ui("writes.linkRemoved", { name: item.name })
          : ui("writes.linked", { name: item.name, agent: agentLink }),
        entityKey("equipment", item.id, `link:${agentLink}`),
      ),
  };
}

/**
 * The writes on a sensor (US-EQU-06): where it sits. It says whether the server saved it, for the row's line (F-0160). The
 * write is run `hushed`: the row of the sensor says the result and offers its undo (US-QS-32, SG-FEED-03), and says it to
 * the live region itself, so it is said once (SG-FEED-02). The undo is the same write with the earlier place.
 */
function sensorWrites(api: string, write: Write, hushed: Hushed): SensorActions {
  return {
    busy: write.running,
    onTarget: (sensor, target) =>
      saved(write, hushed, {
        send: (t, opts) => setSensorTarget(api, t, { id: sensor.id, ...target }, opts),
        success: ui("writes.sensor", { name: sensor.name }),
        // Set-state on the sensor's place: the operation only, the target is the body (US-QS-03).
        scope: entityKey("sensor", sensor.id, "target"),
      }),
  };
}

/** The writes on sharing (US-EQU-12): who may see a piece of equipment. */
function sharingWrites(
  api: string,
  write: Write,
  shared: ReadonlyMap<string, string | null>,
): SharingActions {
  return {
    busy: write.running,
    shared,
    onShare: (item, share, note) =>
      void write.run(
        (t, opts) => setEquipmentSharing(api, t, { id: item.id, share, note }, opts),
        share === EQUIPMENT_SHARE_FRIENDS
          ? ui("writes.shared", { name: item.name })
          : ui("writes.unshared", { name: item.name }),
        // Set-state with a free-text note: the operation only, the note is the body (US-QS-03).
        entityKey("equipment", item.id, "share"),
      ),
  };
}

/** Runs a change whose row says its result itself: the live region stays silent for the write, so it is heard once. */
type Hushed = (run: () => Promise<void>) => Promise<void>;

/**
 * The writes on a lamp and its device, one state for all of them (P-10). The result of a write is said to the live region,
 * never boxed: it shows at its row or control (SG-FEED-01, SG-FEED-04, F-0160). A refusal is not said: the layer shows it
 * as an alert. The state of a lamp, the supply and the place of a sensor show their result with "Rückgängig" in their own
 * row for the undo window (`ZonesView`, `Supply`, `SensorsView`; SG-FEED-03, US-QS-32): the view says its result itself, so
 * these writes are run `hushed`.
 */
export function useLampActions(
  api: string,
  token: Token,
  onWritten: () => void,
  shared: readonly { equipmentId: string; note: string | null }[],
) {
  const say = useSay();
  const quiet = useRef(0);
  const write = useWriteAction(token, onWritten, (message, kind) => {
    if (kind !== "error" && quiet.current === 0) say(message);
  });
  // A depth, not a flag: a run that ends must not end the silence of another one that is still going.
  const hushed: Hushed = async (run) => {
    quiet.current += 1;
    try {
      await run();
    } finally {
      quiet.current -= 1;
    }
  };
  return {
    actions: zoneWrites(api, write, hushed),
    light: lightWrites(api, write),
    maintenance: maintenanceWrites(api, write),
    supply: supplyWrites(api, write, hushed),
    sensors: sensorWrites(api, write, hushed),
    sharing: sharingWrites(api, write, new Map(shared.map((r) => [r.equipmentId, r.note]))),
    error: write.error,
    failures: write.failures,
  };
}
