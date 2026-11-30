import type { Candidate, CandidateList } from "@pflanzendex/core";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { LayerOpener } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Wishlist } from "../../../wishlist-api";
import table from "../../../wishlist.de.json";
import { WishRow } from "../../rows/wish-row/wish-row";
import { HINTS_LAYER, hintCount } from "../../layers/wishlist-layers/wishlist-layers";

const t = texts(table);

export function Candidates(props: {
  list: CandidateList;
  onBuy: (c: Candidate) => void;
  onDiscard: (c: Candidate) => void;
  busy: boolean;
  /** How the stored pictures of the wishes are fetched privately (US-WUN-04, P-05). */
  access: PhotoAccess;
}) {
  const { list } = props;
  // The starting value until the layout measures the free height; then the page holds the whole rows that fit (issue 1154).
  const size = useRowPageSize();
  if (list.candidates.length === 0)
    // The text names the "+" of the header, where "Wunsch erfassen" is now (SG-HEAD-05, P-09).
    return (
      <EmptyState
        title={t("candidates.emptyTitle")}
        description={[list.hint.nextAction, t("candidates.emptyAction")].filter(Boolean).join(" ")}
      />
    );
  return (
    <>
      {/* No line when the first row already says what to do (US-QS-32, F-0162). */}
      {list.hint.nextAction ? (
        <p className="text-sm text-muted-foreground">{list.hint.nextAction}</p>
      ) : null}
      <ScrollEntries
        items={list.candidates}
        pageSize={size}
        fit
        label={t("candidates.label")}
        listClassName={OBJECT_GROUP}
        getKey={(c) => c.id}
        renderItem={(c, i) => (
          <WishRow
            c={c}
            rank={i + 1}
            onBuy={props.onBuy}
            onDiscard={props.onDiscard}
            busy={props.busy}
            access={props.access}
          />
        )}
      />
    </>
  );
}

/**
 * The row of controls (US-QS-22): the layer of the hints with its count. "Wunsch erfassen", "Gekauft" and "Verworfen" are
 * in the bar of the page (SG-HEAD-05, US-WUN-03), so a list without hints has no row at all.
 */
export function Controls(props: { data: Wishlist }) {
  const hints = hintCount(props.data.list);
  if (hints === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <LayerOpener id={HINTS_LAYER}>{t("controls.hints", { count: hints })}</LayerOpener>
    </div>
  );
}
