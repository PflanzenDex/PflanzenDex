import type { Reproposal } from "@pflanzendex/core";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { SpeciesNameInline } from "@/shared/species-name/species-name";
import { FIELD_LABELS, FIELD_ROWS, rowValue } from "../../../shared/proposal-fields";
import { REASON_LABEL } from "../../../shared/rejection-reason/rejection-reason";
import { dayOf } from "../../review-text";
import { FactCard, ValueRow } from "../case-sections/case-sections";
import table from "./case-history.de.json";

const t = texts(table);

/** Every filled value of the earlier version, the Latin name first, in the order of the case page; an unknown required value says so (P-08). */
function previousRows(previous: Reproposal["previous"]) {
  const rows = FIELD_ROWS.flatMap((row) => {
    const value = rowValue(row, previous);
    return value === null ? [] : [{ id: row.id, label: row.label, value }];
  });
  const latin = <SpeciesNameInline scientific={previous.latinName} german={null} />;
  return [{ id: "latinName", label: FIELD_LABELS.latinName, value: latin }, ...rows];
}

/**
 * An earlier version of the proposal that was rejected and proposed again (US-BES-10, P-10): the day of the new proposal, the
 * reason of the rejection and the values as they were. The look is that of the sections above, neutral: it is the record of
 * what happened, not a warning (SG-COLOR-04). Who decided is not part of it (P-05).
 */
function HistoryEntry(props: { entry: Reproposal; title: string }) {
  const { entry } = props;
  return (
    <GroupedList label={props.title} free>
      <FactCard>
        <ValueRow label={t("label.again")}>{dayOf(entry.decidedAt)}</ValueRow>
        <ValueRow label={REASON_LABEL}>{entry.reason}</ValueRow>
        {previousRows(entry.previous).map((row) => (
          <ValueRow key={row.id} label={row.label}>
            {row.value}
          </ValueRow>
        ))}
      </FactCard>
    </GroupedList>
  );
}

/**
 * The earlier versions of a case the creator proposed again (US-BES-10, Q-166), oldest first, between the current values and
 * the decision, so the reviewer sees what was rejected and why before deciding on the changed proposal. A case that was never
 * rejected has no section.
 */
export function CaseHistory({ history }: { history: readonly Reproposal[] }) {
  return (
    <>
      {history.map((entry, index) => (
        <HistoryEntry
          key={entry.caseId + entry.decidedAt}
          entry={entry}
          title={
            history.length === 1
              ? t("section.one")
              : t("section.many", { n: index + 1, total: history.length })
          }
        />
      ))}
    </>
  );
}
