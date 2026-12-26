import type { BoughtList as Bought, BoughtWish } from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { plantAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import table from "../../wishlist.de.json";
import { CreateSpecimenButton, ReopenButton, type WishToPlant } from "../../actions/actions";
import { HistoryRow } from "../history-row/history-row";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";

const t = texts(table);
const plural = plurals(table);

/**
 * The bought wishes (US-WUN-03, Q-109): they left the candidate list but are kept, so a purchase never disappears silently
 * (P-10). They are object rows of the page "Gekauft" (US-QS-32, SG-LIST-03). A wish that became a plant opens the plant and says
 * "Pflanze angelegt"; it offers no action, because the plant exists. A wish without a plant offers the way to the plant
 * (US-WUN-05) and the way back, "Wieder offen" (US-WUN-03), as its action beside the row. Without bought wishes the page says
 * so and what to do next, as its menu entry stays (SG-HEAD-05, P-09).
 */
export function BoughtList(props: {
  bought: Bought;
  /** How the stored pictures are fetched privately (US-WUN-04, P-05). */
  access: PhotoAccess;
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
  const actions = (w: BoughtWish) => {
    const wish = { id: w.id, name: w.name, german: w.german, title: w.title };
    return (
      <ControlRow justify="end">
        {onCreateSpecimen && (
          <CreateSpecimenButton named variant="tinted" wish={wish} onCreate={onCreateSpecimen} />
        )}
        <ReopenButton
          wish={wish}
          onReopen={props.onReopen}
          busy={props.busy}
          variant={onCreateSpecimen ? "plain" : "tinted"}
        />
      </ControlRow>
    );
  };
  return (
    <>
      <p className="m-0 text-sm text-muted-foreground">
        {bought.hint.text} {plural.word("sub.boughtNext", bought.bought.length)}
      </p>
      <ScrollEntries
        items={bought.bought}
        pageSize={6}
        label={t("sub.boughtLabel")}
        listClassName={OBJECT_GROUP}
        getKey={(w) => w.id}
        renderItem={(w) =>
          w.specimenId !== null ? (
            <HistoryRow
              wish={w}
              access={props.access}
              extra={t("row.planted")}
              to={plantAddress(w.specimenId)}
            />
          ) : (
            <HistoryRow wish={w} access={props.access} action={actions(w)} />
          )
        }
      />
    </>
  );
}
