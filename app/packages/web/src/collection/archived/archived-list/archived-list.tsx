import type { ArchivedEntry } from "@pflanzendex/core";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { Button } from "@/shared/ui/button";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { texts } from "@/shared/lib/text-rules/texts";
import { dateText } from "../../specimens/model/text";
import table from "./archived-list.de.json";

const t = texts(table);

/**
 * The plant's own name and its species (DM-BES-03, owner answer Q-68): a name that starts with the species and a dash is
 * "<species> – <own name>", so the title is the own name and the species stands once, in the meta line. Any other name stays
 * whole, so nothing disappears (P-10).
 */
function titleOf(e: ArchivedEntry): string {
  const prefix = e.speciesName === null ? null : `${e.speciesName} – `;
  return prefix !== null && e.name.startsWith(prefix) && e.name.length > prefix.length
    ? e.name.slice(prefix.length)
    : e.name;
}

/**
 * The one meta line of an archived plant (F-0128, SG-LIST-04): the species, the archive date and, where the keeper gave
 * one, the reason. The parts break between " · ", never inside one. An archive in one tap has no reason (issue 1977); none is
 * written then, and none is invented (P-08).
 */
function metaOf(e: ArchivedEntry): string {
  return [
    e.speciesName ?? t("speciesUnknown"),
    t("archivedOn", { date: dateText(e.archivedAt) }),
    e.archivedReason.trim() === "" ? null : t("reason", { reason: e.archivedReason }),
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
}

/**
 * The archive (US-BES-07, US-QS-32): one flat row per archived plant (SG-LIST-03) with its thumbnail placeholder, its own name
 * and one meta line. The actions "Fangdatum ändern" (US-BES-11, archived plants still count for the Pokédex date) and
 * "Wiederherstellen" sit beside the row; they wrap below it where the text leaves no room. Without archived specimens the
 * section does not exist.
 */
export function ArchivedList(props: {
  entries: readonly ArchivedEntry[];
  onRestore: (e: { id: string; name: string }) => void;
  /** Opens the catch date correction (US-BES-11); archived specimens still count for the Pokédex date. */
  onCatchDate?: (e: { id: string; name: string; caughtAt: string | null }) => void;
}) {
  if (props.entries.length === 0) return null;
  return (
    <GroupedList label={t("title")} footer={t("intro")} className="mt-6">
      {props.entries.map((e) => (
        <li key={e.id} className={HAIRLINE}>
          <ObjectRow
            title={titleOf(e)}
            meta={metaOf(e)}
            action={
              <div className="flex flex-wrap items-center justify-end gap-1">
                {props.onCatchDate && (
                  <Button
                    type="button"
                    variant="plain"
                    size="sm"
                    aria-label={t("catchDateLabel", { name: e.name })}
                    onClick={() => props.onCatchDate?.(e)}
                  >
                    {t("catchDate")}
                  </Button>
                )}
                <NetworkSlot visible={false}>
                  <Button
                    type="button"
                    variant="tinted"
                    size="sm"
                    needsNetwork
                    aria-label={t("restoreLabel", { name: e.name })}
                    onClick={() => props.onRestore(e)}
                  >
                    {t("restore")}
                  </Button>
                </NetworkSlot>
              </div>
            }
          />
        </li>
      ))}
    </GroupedList>
  );
}
