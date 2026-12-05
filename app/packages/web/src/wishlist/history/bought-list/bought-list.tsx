import type { BoughtList as Bought } from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { CreateSpecimenButton, ReopenButton, type WishToPlant } from "../../actions/actions";

/**
 * The bought wishes (US-WUN-03): they left the candidate list but are kept, so a purchase never disappears silently
 * (P-10). Says what to do next (P-09). A wish without a specimen offers the way to the plant (US-WUN-05) and the way back,
 * "Wieder offen" (US-WUN-03); a linked one says "Gekauft → Pflanze angelegt" and offers neither, because the plant exists.
 * Without bought wishes the layer says so and what to do next, as its menu entry stays (SG-HEAD-05).
 */
export function BoughtList(props: {
  bought: Bought;
  /** Starts the way to the plant for a bought wish; without it there is no such action. */
  onCreateSpecimen?: (w: WishToPlant) => void;
  /** "Wieder offen": the wish is on the wishlist again (US-WUN-03). */
  onReopen: (w: WishToPlant) => void;
  /** A write runs: the actions wait, so a double tap writes once (DS-50). */
  busy: boolean;
}) {
  const { bought, onCreateSpecimen } = props;
  if (bought.bought.length === 0)
    return <EmptySection text={`${bought.hint.text} ${bought.hint.nextAction}`} />;
  return (
    <section aria-labelledby="bought-title" className="flex min-w-0 flex-col gap-2">
      <h2 id="bought-title" className="text-base font-semibold">
        Gekauft
      </h2>
      <p className="text-muted-foreground">
        {bought.hint.text} Sie stehen nicht mehr in der Wunschliste, bleiben aber hier erhalten.
      </p>
      <p className="font-semibold">{bought.hint.nextAction}</p>
      <ScrollEntries
        items={bought.bought}
        pageSize={4}
        label="Gekaufte Wünsche"
        getKey={(w) => w.id}
        renderItem={(w) => (
          <div className="grid break-words rounded-lg border border-border p-3">
            <span>{w.title}</span>
            {w.specimenId !== null ? (
              <span className="text-sm text-muted-foreground">Gekauft → Pflanze angelegt</span>
            ) : (
              <>
                {onCreateSpecimen && (
                  <CreateSpecimenButton
                    named
                    variant="tinted"
                    wish={{ id: w.id, name: w.name, title: w.title }}
                    onCreate={onCreateSpecimen}
                  />
                )}
                <ReopenButton
                  wish={{ id: w.id, name: w.name, title: w.title }}
                  onReopen={props.onReopen}
                  busy={props.busy}
                  variant={onCreateSpecimen ? "plain" : "tinted"}
                />
              </>
            )}
          </div>
        )}
      />
    </section>
  );
}
