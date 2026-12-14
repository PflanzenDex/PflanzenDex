import type { DiscardedList as Discarded } from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { ROW_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../wishlist.de.json";
import { ReopenButton, type WishToPlant } from "../../actions/actions";

const t = texts(table);

/**
 * The discarded wishes (US-WUN-05, Q-109): they left the candidate list but are kept, so a discarded wish never disappears
 * silently (P-10). They are flat rows of the page "Verworfen"; each has "Wieder offen" (US-WUN-03): it is on the wishlist
 * again. Without discarded wishes the page says so and what to do next, as its menu entry stays (SG-HEAD-05, P-09).
 */
export function DiscardedList(props: {
  discarded: Discarded;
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
        listClassName={ROW_GROUP}
        getKey={(w) => w.id}
        renderItem={(w) => (
          <div className="grid min-w-0 gap-1 px-4 py-3 [overflow-wrap:anywhere]">
            <span>{w.title}</span>
            <div>
              <ReopenButton
                wish={{ id: w.id, name: w.name, title: w.title }}
                onReopen={props.onReopen}
                busy={props.busy}
              />
            </div>
          </div>
        )}
      />
    </>
  );
}
