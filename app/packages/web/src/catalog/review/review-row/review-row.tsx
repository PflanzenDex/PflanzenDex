import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { SCIENTIFIC } from "@/shared/species-name/species-name";
import { nameOrUnknown } from "../review-text";

/** One row of the Prüfliste: an open proposal, a decided case or an approved batch (US-BES-10, Q-160). */
export interface CaseRowItem {
  readonly id: string;
  /** The Latin name; `null` for a case whose name the reviewer may not read (P-08). */
  readonly name: string | null | undefined;
  /** The meta line: kind and age, or decision and day, then the flags; two rows never differ by their name alone. */
  readonly meta: string;
}

/**
 * A case as an object row (SG-LIST-03): the thumbnail place, the Latin name in italics as its title, the meta line and
 * the chevron. Choosing it pushes the page of the case (`/review/<id>`), so the way back leads to the list.
 */
function CaseRow({ item }: { item: CaseRowItem }) {
  const known = item.name !== null && item.name !== undefined && item.name !== "";
  return (
    <ObjectRow
      to={`${PATHS.review}/${encodeURIComponent(item.id)}`}
      linkState={pushedState()}
      title={known ? <i className={SCIENTIFIC}>{item.name}</i> : nameOrUnknown(item.name)}
      meta={item.meta}
    />
  );
}

/**
 * The rows of one choice of the list, in whole rows as the page lets them fit (US-QS-15): a flat group of object rows that
 * flows in the page. A changed choice (`resetKey`) starts at the first row.
 */
export function CaseRows(props: {
  items: readonly CaseRowItem[];
  label: string;
  resetKey: string;
}) {
  // Eight rows from 1024 px: ten rows do not fit a 900 px screen beside the title (starting values, US-QS-22).
  const size = Math.min(useRowPageSize(), 8);
  return (
    <ScrollEntries
      items={props.items}
      pageSize={size}
      label={props.label}
      listClassName={OBJECT_GROUP}
      resetKey={props.resetKey}
      getKey={(item) => item.id}
      renderItem={(item) => <CaseRow item={item} />}
    />
  );
}
