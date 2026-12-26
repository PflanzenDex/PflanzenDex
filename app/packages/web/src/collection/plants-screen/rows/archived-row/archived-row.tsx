import type { SpecimenCard } from "@pflanzendex/core";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import type { ApiError } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { namedSpecies, nameInText } from "@/shared/species-name/species-name";
import table from "./archived-row.de.json";

const t = texts(table);

/**
 * The row of an archived plant stays in its place for the undo window as "„Name“ archiviert · Rückgängig" (SG-FEED-01,
 * SG-FEED-03, issue 1977): the plant is gone from the server's list, the row says so and offers the way back. The item of the list
 * has no padding of its own, so the row brings the inset of a list row (16 px sideways, 12 px above and below) and keeps the
 * 44 px of a row: first, in the middle or alone, its text stays clear of the rounded corners and the hairline (SG-SHAPE-07).
 */
export function ArchivedRow(props: {
  card: SpecimenCard;
  result: string;
  onUndo: () => void;
  /** The refusal of the undo: an alert under the row, which keeps its undo (SG-FEED-01, P-10). */
  refusal?: ApiError | undefined;
}) {
  return (
    <>
      <div className="flex min-h-11 items-center px-4 py-3">
        <UndoRow
          result={nameInText(props.result, namedSpecies(props.card.speciesLatinName, null))}
          subject={t("undo.subject", { name: props.card.name })}
          onUndo={props.onUndo}
          needsNetwork
        />
      </div>
      {props.refusal && (
        <div className="px-4 pb-3">
          <Banner variant="error">{refusalText(props.refusal)}</Banner>
        </div>
      )}
    </>
  );
}
