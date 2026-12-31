import { HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import {
  SourceLinks,
  type LinkedSource,
} from "@/shared/patterns/elements/source-links/source-links";

/**
 * A row of "Heute" whose statement has sources (US-VAR-08): the row opens its place as every other row, and the sources
 * stand under it, outside the link, so no link holds another one (SG-PHOTO-04). The text of the sources is in line with the
 * text of the row.
 */
export function SourcedRow(props: {
  title: string;
  meta: string;
  to: string;
  sources: readonly LinkedSource[];
  trailing?: string | undefined;
  /** The row is one of a list that wraps it (`ScrollEntries`), so it is no list item of its own. */
  bare?: boolean | undefined;
}) {
  const row = (
    <>
      <GroupedRow
        bare
        {...(props.bare ? { dense: true } : {})}
        to={props.to}
        title={props.title}
        meta={props.meta}
        {...(props.trailing === undefined ? {} : { trailing: props.trailing })}
      />
      <div className="px-4 pb-2 text-muted-foreground">
        <SourceLinks sources={props.sources} />
      </div>
    </>
  );
  return props.bare ? row : <li className={HAIRLINE}>{row}</li>;
}
