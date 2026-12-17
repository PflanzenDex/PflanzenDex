import type { DiscardedList as Discarded } from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../wishlist.de.json";
import { ReopenButton, type WishToPlant } from "../../actions/actions";
import { HistoryRow } from "../history-row/history-row";

const t = texts(table);

/**
 * The discarded wishes (US-WUN-05, Q-109): they left the candidate list but are kept, so a discarded wish never disappears
 * silently (P-10). They are object rows of the page "Verworfen" (US-QS-32, SG-LIST-03); each has "Wieder offen" (US-WUN-03,
 * Q-28) as the one action beside the row: the wish is on the wishlist again. Without discarded wishes the page says so and what
 * to do next, as its menu entry stays (SG-HEAD-05, P-09).
 */
export function DiscardedList(props: {
  discarded: Discarded;
  /** How the stored pictures are fetched privately (US-WUN-04, P-05). */
  access: PhotoAccess;
  onReopen: (w: WishToPlant) => void;
  /** A write runs: the action waits, so a double tap writes once (DS-50). */
  busy: boolean;
}) {
  const { discarded } = props;
  if (discarded.discarded.length === 0)
    return <EmptySection text={`${discarded.hint.text} ${discarded.hint.nextAction}`} />;
  return (
    <>
      <p className="m-0 text-sm text-muted-foreground">{discarded.hint.text}</p>
      <ScrollEntries
        items={discarded.discarded}
        pageSize={6}
        label={t("sub.discardedLabel")}
        listClassName={OBJECT_GROUP}
        getKey={(w) => w.id}
        renderItem={(w) => (
          <HistoryRow
            wish={w}
            access={props.access}
            action={
              <ReopenButton
                flush
                wish={{ id: w.id, name: w.name, title: w.title }}
                onReopen={props.onReopen}
                busy={props.busy}
              />
            }
          />
        )}
      />
    </>
  );
}
