import type { BoughtList as Bought } from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { ROW_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../wishlist.de.json";
import { CreateSpecimenButton, ReopenButton, type WishToPlant } from "../../actions/actions";

const t = texts(table);

/**
 * The bought wishes (US-WUN-03, Q-109): they left the candidate list but are kept, so a purchase never disappears silently
 * (P-10). They are flat rows of the page "Gekauft". A wish without a specimen offers the way to the plant (US-WUN-05) and the
 * way back, "Wieder offen" (US-WUN-03); a linked one says "Gekauft → Pflanze angelegt" and offers neither, because the plant
 * exists. Without bought wishes the page says so and what to do next, as its menu entry stays (SG-HEAD-05, P-09).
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
    <>
      <p className="m-0 text-sm text-muted-foreground">
        {bought.hint.text} {t("sub.boughtNext")}
      </p>
      <ScrollEntries
        items={bought.bought}
        pageSize={6}
        label={t("sub.boughtLabel")}
        listClassName={ROW_GROUP}
        getKey={(w) => w.id}
        renderItem={(w) => (
          <div className="grid min-w-0 gap-1 px-4 py-3 [overflow-wrap:anywhere]">
            <span>{w.title}</span>
            {w.specimenId !== null ? (
              <span className="text-sm text-muted-foreground">{t("sub.linked")}</span>
            ) : (
              <div className="flex flex-wrap gap-x-2">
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
              </div>
            )}
          </div>
        )}
      />
    </>
  );
}
