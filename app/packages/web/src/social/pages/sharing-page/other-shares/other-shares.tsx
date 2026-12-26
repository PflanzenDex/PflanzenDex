import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { EXCHANGE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { EQUIPMENT_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/device-address";
import { WISHLIST_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/wish-address";
import {
  SHARED_KINDS,
  sharedLine,
  sharedTitle,
  type SharedKind,
} from "../../../parts/shared-fields/shared-fields";

/** Where each kind of share is set (Q-147). */
const SETTING: Record<SharedKind, string> = {
  equipment: EQUIPMENT_MODE_ADDRESS,
  wishes: WISHLIST_MODE_ADDRESS,
  offers: EXCHANGE_PATH,
};

/**
 * Devices, wishes and offers on the page "Was Freunde sehen" (US-QS-32, Q-147, F-0256): each is shared where it lives (a device
 * in its list, a wish at the wish, an offer in the exchange), so the page names the fields friends see of it and leads
 * to that place (P-09). Titles and lines come from the same source as the help (`sharedTitle`, `sharedLine`).
 */
export function OtherShares() {
  return (
    <GroupedList>
      {SHARED_KINDS.map((kind) => (
        <GroupedRow
          key={kind}
          to={SETTING[kind]}
          title={sharedTitle(kind)}
          meta={sharedLine(kind)}
        />
      ))}
    </GroupedList>
  );
}
