import type { Lamp } from "@pflanzendex/core";
import type { ChangeResult } from "@/shared/feedback/change-line/use-change-undo";
import type { EquipmentStatus } from "../../../equipment-api";

export interface LampActions {
  /** Moves a lamp; resolves with whether the server saved it. */
  onZone: (lamp: Lamp, lightZoneId: string) => Promise<boolean>;
  /** Saves the state of a lamp; resolves with whether the server saved it (a refusal shows at the layer, P-10). */
  onStatus: (lamp: Lamp, status: EquipmentStatus) => Promise<boolean>;
  busy: boolean;
}

/** What the rows of the lamps use: the state is changed with its undo offered at the row (US-QS-32). */
export interface LampRowActions {
  busy: boolean;
  onZone: (lamp: Lamp, lightZoneId: string) => void;
  onStatus: (lamp: Lamp, status: EquipmentStatus) => void;
  resultOf: (lamp: Lamp) => ChangeResult | null;
  /** True once for the new row of a lamp the keeper just moved: it stands in the section of `zoneId` (US-QS-15). */
  takeMoved: (lampId: string, zoneId: string) => boolean;
}
