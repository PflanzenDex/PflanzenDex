import type { ArchivedEntry } from "@pflanzendex/core";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { Button } from "@/shared/ui/button";
import type { ApiError } from "@/shared/data";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { placeHeld, type Held } from "@/shared/feedback/undo-row/use-undo";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { refusalText } from "@/shared/lib/error-text";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { texts } from "@/shared/lib/text-rules/texts";
import { dateText } from "../../specimens/model/text";
import { ArchiveReasonSelect } from "../archive-reason-select/archive-reason-select";
import { reasonText } from "../archive-reason-select/archive-reason-text";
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
 * The one meta line of an archived plant (F-0128, SG-LIST-04): the species, the archive date and the reason, or "Grund
 * unbekannt" while none is set. The parts break between " · ", never inside one. An archive in one tap has no reason (issue
 * 1977); the keeper names it with "Grund angeben", and none is invented (P-08).
 */
function metaOf(e: ArchivedEntry): string {
  return [
    e.speciesName ?? t("speciesUnknown"),
    t("archivedOn", { date: dateText(e.archivedAt) }),
    reasonText(e.archivedReason),
  ].join(" · ");
}

/**
 * A refusal at the row it belongs to (SG-FEED-01, P-10): an alert with the text of its code, in the inset of a list row. It
 * takes no focus: the button that caused the write keeps it.
 */
function RowAlert(props: { error: ApiError }) {
  return (
    <Banner variant="error" className="mx-4 mb-3">
      {refusalText(props.error)}
    </Banner>
  );
}

/** A plant that was restored a moment ago: its row says so and offers the way back (SG-FEED-03). */
function RestoredRow(props: { entry: ArchivedEntry; result: string; onUndo: () => void }) {
  // The inset of a list row and its 44 px: the text stays clear of the corners (SG-SHAPE-07).
  return (
    <div className="flex min-h-11 items-center px-4 py-3">
      <UndoRow result={props.result} subject={props.entry.name} onUndo={props.onUndo} />
    </div>
  );
}

function ArchivedRow(props: {
  entry: ArchivedEntry;
  onRestore: () => void;
  onCatchDate?: (() => void) | undefined;
  onReason?: ((reason: string | null) => Promise<boolean>) | undefined;
}) {
  const e = props.entry;
  const { onReason } = props;
  return (
    <>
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
                onClick={props.onCatchDate}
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
                onClick={props.onRestore}
              >
                {t("restore")}
              </Button>
            </NetworkSlot>
          </div>
        }
      />
      {onReason && (
        <div className="px-4 pb-3">
          <ArchiveReasonSelect value={e.archivedReason} subject={e.name} onChange={onReason} />
        </div>
      )}
    </>
  );
}

/**
 * The archive (US-BES-07, US-QS-32): one flat row per archived plant (SG-LIST-03) with its thumbnail placeholder, its own name
 * and one meta line. The actions "Fangdatum ändern" (US-BES-11, archived plants still count for the Pokédex date) and
 * "Wiederherstellen" sit beside the row; they wrap below it where the text leaves no room. Under the row the select "Grund
 * angeben" sets the reason the archive did not ask for (issue 1977; the meta line says "Grund unbekannt" until then). A plant that was just restored
 * keeps its place as "„Name“ wiederhergestellt · Rückgängig" for the undo window (`held`, SG-FEED-03): the keeper sees the
 * result where the row was. The refusal of a write on a plant is an alert under its row (`refusals`). Without archived or held
 * specimens the section does not exist.
 */
export function ArchivedList(props: {
  entries: readonly ArchivedEntry[];
  /** The plants restored a moment ago: their rows show the result and the undo in place. */
  held?: readonly Held<ArchivedEntry>[];
  onUndo?: (e: ArchivedEntry) => void;
  /** The latest refusal of a write on a plant, by its id. */
  refusals?: Readonly<Record<string, ApiError>>;
  /** Restores the plant; `index` is the place of its row, where the undo row takes over. */
  onRestore: (e: ArchivedEntry, index: number) => void;
  /** Opens the catch date correction (US-BES-11); archived specimens still count for the Pokédex date. */
  onCatchDate?: (e: { id: string; name: string; caughtAt: string | null }) => void;
  /** Sets, changes or clears the reason of a plant (issue 1977); resolves with `true` when it was saved. Without it the row offers no control. */
  onReason?: (e: ArchivedEntry, reason: string | null) => Promise<boolean>;
}) {
  const held = props.held ?? [];
  const rows = placeHeld(props.entries, held, (e) => e.id);
  if (rows.length === 0) return null;
  const { onCatchDate, onReason } = props;
  return (
    <GroupedList label={t("title")} footer={t("intro")} className="mt-6">
      {rows.map((e, index) => {
        const hold = held.find((h) => h.key === e.id);
        const refusal = props.refusals?.[e.id];
        return (
          <li key={e.id} className={HAIRLINE}>
            {hold ? (
              <RestoredRow entry={e} result={hold.result} onUndo={() => props.onUndo?.(e)} />
            ) : (
              <ArchivedRow
                entry={e}
                onRestore={() => props.onRestore(e, index)}
                onCatchDate={onCatchDate ? () => onCatchDate(e) : undefined}
                onReason={onReason ? (reason) => onReason(e, reason) : undefined}
              />
            )}
            {refusal && <RowAlert error={refusal} />}
          </li>
        );
      })}
    </GroupedList>
  );
}
