import type { DiscardedList as Discarded } from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { ReopenButton, type WishToPlant } from "../../actions/actions";

/**
 * The discarded wishes (US-WUN-05): they left the candidate list but are kept, so a discarded wish never disappears
 * silently (P-10). Says what to do next (P-09). Each wish has "Wieder offen" (US-WUN-03): it is on the wishlist again.
 * Without discarded wishes the layer says so and what to do next, as its menu entry stays (SG-HEAD-05).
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
    <section aria-labelledby="discarded-title" className="flex min-w-0 flex-col gap-2">
      <h2 id="discarded-title" className="text-base font-semibold">
        Verworfen
      </h2>
      <p className="text-muted-foreground">{discarded.hint.text}</p>
      <p className="font-semibold">{discarded.hint.nextAction}</p>
      <ScrollEntries
        items={discarded.discarded}
        pageSize={6}
        label="Verworfene Wünsche"
        getKey={(w) => w.id}
        renderItem={(w) => (
          <div className="grid break-words rounded-lg border border-border p-3">
            <span>{w.title}</span>
            <ReopenButton
              wish={{ id: w.id, name: w.name, title: w.title }}
              onReopen={props.onReopen}
              busy={props.busy}
            />
          </div>
        )}
      />
    </section>
  );
}
