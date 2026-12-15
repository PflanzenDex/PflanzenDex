import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { EXCHANGE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { EQUIPMENT_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/device-address";
import { WISHLIST_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/wish-address";
import { sharedLine, type SharedKind } from "../../../parts/shared-fields/shared-fields";
import table from "../../../social.de.json";

const tx = texts(table);

/** The other things the keeper shares, each with the row to its own setting (Q-147): the line says what friends see of it. */
const ROWS: readonly { kind: SharedKind; to: string; title: () => string }[] = [
  { kind: "equipment", to: EQUIPMENT_MODE_ADDRESS, title: () => tx("sharing.other.equipment") },
  { kind: "wishes", to: WISHLIST_MODE_ADDRESS, title: () => tx("sharing.other.wishes") },
  { kind: "offers", to: EXCHANGE_PATH, title: () => tx("sharing.other.offers") },
];

/**
 * Devices, wishes and offers on the page "Was Freunde sehen" (US-QS-32, Q-147, F-0256): each is shared where it lives (a device
 * in its list, a wish at the wish, an offer in the exchange), so the page names the fields friends see of it and leads
 * to that place (P-09). The lines come from the same source as the help (`sharedLine`).
 */
export function OtherShares() {
  return (
    <GroupedList>
      {ROWS.map((row) => (
        <GroupedRow key={row.kind} to={row.to} title={row.title()} meta={sharedLine(row.kind)} />
      ))}
    </GroupedList>
  );
}
