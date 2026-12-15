import type { ReviewEntry, Species } from "@pflanzendex/core";
import { cn } from "@/shared/lib/utils";
import { GROUP, HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { PageSubject } from "@/shared/patterns/navigation/page-header/page-header";
import { SCIENTIFIC } from "@/shared/species-name/species-name";
import { texts } from "@/shared/lib/text-rules/texts";
import { Badge } from "@/shared/ui/badge";
import { FIELD_ROWS, rowValue, type FieldSection } from "../../../shared/proposal-fields";
import { batchMeta, isBatch, nameOrUnknown, proposalMeta } from "../../review-text";
import table from "./case-sections.de.json";

const t = texts(table);

/** One section of the fields of the proposal: a label above each value, an empty optional field left out (US-BES-10, P-08). */
function FieldSectionView(props: { species: Species; section: FieldSection; label: string }) {
  const rows = FIELD_ROWS.flatMap((row) => {
    const value = row.section === props.section ? rowValue(row, props.species) : null;
    return value === null ? [] : [{ row, value }];
  });
  if (rows.length === 0) return null;
  return (
    <GroupedList label={props.label} free>
      <dl className={GROUP}>
        {rows.map(({ row, value }) => (
          <div key={row.id} className={cn(HAIRLINE, "flex min-w-0 flex-col gap-0.5 px-4 py-3")}>
            <dt className="text-sm text-muted-foreground">{row.label}</dt>
            <dd className="m-0 whitespace-pre-line text-base [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
    </GroupedList>
  );
}

/**
 * The fields of a case in the two sections "Angaben" and "Beschreibung" (US-BES-10): every filled field of the proposal
 * once, an unknown required field with its label and "unbekannt". Proposal form and case read one field list
 * (`proposal-fields`), so a field of the form cannot be missing here. A case whose content the reviewer may not read says so.
 */
export function CaseSections({ species }: { species: Species | null }) {
  if (species === null)
    return <p className="m-0 text-sm text-muted-foreground">{t("unavailable")}</p>;
  return (
    <>
      <FieldSectionView species={species} section="facts" label={t("section.facts")} />
      <FieldSectionView species={species} section="texts" label={t("section.texts")} />
    </>
  );
}

/** The kind and age of the case, and the marking of an AI proposal, above its sections (US-BES-10). */
export function CaseNotes({ entry, now }: { entry: ReviewEntry; now: number }) {
  const line = isBatch(entry) ? batchMeta(entry) : proposalMeta(entry, now);
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="m-0 text-sm text-muted-foreground">{metaParts(line)}</p>
      {entry.aiCreated && (
        <Badge variant="warning" className="whitespace-normal">
          {t("ai")}
        </Badge>
      )}
    </div>
  );
}

/** The name of the species as the first line of the page, in italics (SG-HEAD-01, SG-TYPE-08); a name the reviewer may not read says so (P-08). */
export function CaseName({ name }: { name: string | null | undefined }) {
  const known = name !== null && name !== undefined && name !== "";
  return (
    <PageSubject>{known ? <i className={SCIENTIFIC}>{name}</i> : nameOrUnknown(name)}</PageSubject>
  );
}
