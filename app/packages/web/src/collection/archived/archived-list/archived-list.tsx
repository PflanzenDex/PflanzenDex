import type { ArchivedEntry } from "@pflanzendex/core";
import type { ReactNode } from "react";
import type { ApiError } from "@/shared/data";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { placeHeld, type Held } from "@/shared/feedback/undo-row/use-undo";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { plantAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { walkRowId, walkState } from "@/shared/patterns/navigation/walk/walk-order";
import { refusalText } from "@/shared/lib/error-text";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { useObjectPhoto } from "@/shared/lists/object-row/use-object-photo";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import { namedSpecies, nameInText, plantNameText } from "@/shared/species-name/species-name";
import { dateText } from "../../specimens/model/text";
import { reasonText } from "../archive-reason-select/archive-reason-text";
import { speciesOf, titleIsSpecies, titleOf } from "../archived-name";
import { fromArchiveState } from "./from-archive";
import table from "./archived-list.de.json";

const t = texts(table);

/**
 * The one meta line of an archived plant (F-0128, SG-LIST-04): the species (unless the title is the species already, Q-68), the
 * archive date and the reason, or "Grund unbekannt" while none is set. The parts break between " · ", never inside one. An
 * archive in one tap has no reason (issue 1977); the keeper names it with "Grund angeben" on the page of the plant, and none is
 * invented (P-08).
 */
function metaOf(e: ArchivedEntry): ReactNode {
  const rest = [
    t("archivedOn", { date: dateText(e.archivedAt) }),
    reasonText(e.archivedReason),
  ].join(" · ");
  if (titleIsSpecies(e)) return rest;
  // A flat fragment, so the line still breaks between its parts (`metaParts`).
  return (
    <>
      {speciesOf(e) ?? t("speciesUnknown")}
      {" · "}
      {rest}
    </>
  );
}

/**
 * A refusal at the row it belongs to (SG-FEED-01, P-10): an alert with the text of its code, in the inset of a list row. It
 * takes no focus: the control that caused the write keeps it.
 */
function RowAlert(props: { error: ApiError }) {
  return (
    <div className="px-4 pb-3">
      <Banner variant="error">{refusalText(props.error)}</Banner>
    </div>
  );
}

/** A plant that was restored a moment ago: its row says so and offers the way back (SG-FEED-03). */
function RestoredRow(props: { entry: ArchivedEntry; result: string; onUndo: () => void }) {
  // The inset of a list row and its 44 px: the text stays clear of the corners (SG-SHAPE-07).
  return (
    <div className="flex min-h-11 items-center px-4 py-3">
      <UndoRow
        result={nameInText(props.result, namedSpecies(props.entry.speciesLatinName, null))}
        subject={props.entry.name}
        onUndo={props.onUndo}
        needsNetwork
      />
    </div>
  );
}

/**
 * The row of an archived plant (SG-LIST-03): a link to the page of the plant with the drawn thumbnail, the own name and the
 * one meta line; the chevron is its one trailing element. The thumbnail is the plant's photo when it has one, asked in its
 * thumbnail size once the row is near the viewport, and the drawn placeholder otherwise (US-QS-32, issue 1912, P-08). The page
 * holds what the plant can still do (owner answer Q-85).
 */
function ArchivedRow(props: {
  entry: ArchivedEntry;
  access?: PhotoAccess | undefined;
  /** The ids of the archive as it shows them (US-QS-34): the page walks them. */
  order: readonly string[];
}) {
  const e = props.entry;
  const [ref, src] = useObjectPhoto(props.access, e.photo?.url);
  return (
    <ObjectRow
      id={walkRowId(e.id)}
      rootRef={ref}
      src={src}
      title={plantNameText(titleOf(e), e.speciesLatinName)}
      meta={metaOf(e)}
      to={plantAddress(e.id)}
      linkState={walkState(props.order, fromArchiveState())}
    />
  );
}

/**
 * The archive (US-BES-07, US-QS-32): one flat row per archived plant (SG-LIST-03) with its thumbnail placeholder, its own name
 * and one meta line. The row opens the page of the archived plant (SG-NAV-04, `/collection/plant/<id>`), where its catch date is
 * corrected (US-BES-11), its reason is named (issue 1977, "Grund angeben") and it is restored; the row itself has one
 * trailing element, the chevron. A plant that was just restored keeps its place as "„Name“ wiederhergestellt · Rückgängig" for
 * the undo window (`held`, SG-FEED-03): the keeper sees the result where the row was. The refusal of a write on a plant is an
 * alert under its row (`refusals`). Without archived or held specimens the section does not exist.
 */
export function ArchivedList(props: {
  entries: readonly ArchivedEntry[];
  /** The plants restored a moment ago: their rows show the result and the undo in place. */
  held?: readonly Held<ArchivedEntry>[];
  onUndo?: (e: ArchivedEntry) => void;
  /** The latest refusal of a write on a plant, by its id. */
  refusals?: Readonly<Record<string, ApiError>>;
  /** Where the plants' photos are read from (US-QS-32, issue 1912); without it every row shows the placeholder. */
  access?: PhotoAccess | undefined;
}) {
  const held = props.held ?? [];
  const rows = placeHeld(props.entries, held, (e) => e.id);
  if (rows.length === 0) return null;
  // A restored plant that stays in its place for the undo is no page of the archive (US-QS-34).
  const order = rows.filter((e) => !held.some((h) => h.key === e.id)).map((e) => e.id);
  return (
    <GroupedList footer={t("intro")}>
      {rows.map((e) => {
        const hold = held.find((h) => h.key === e.id);
        const refusal = props.refusals?.[e.id];
        return (
          <li key={e.id} className={HAIRLINE}>
            {hold ? (
              <RestoredRow entry={e} result={hold.result} onUndo={() => props.onUndo?.(e)} />
            ) : (
              <ArchivedRow entry={e} access={props.access} order={order} />
            )}
            {refusal && hold && <RowAlert error={refusal} />}
          </li>
        );
      })}
    </GroupedList>
  );
}
