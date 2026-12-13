import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { ROW_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../flows.de.json";
import { functionName, isShownLocked, lockAddress, lockSentence } from "../model/unlock-texts";
import type { UnlockEntry } from "../model/unlock-api";
import { useUnlocks } from "../model/unlocks/unlocks";

const t = texts(table);

/** Rows per page in the layer until the layout measures its free height (starting value, assumption; issue 1156). */
const PAGE_SIZE = 4;

/**
 * The functions that are really held back, as flat grouped rows (US-ONB-05, US-QS-32, F-0099): the function's name, under it
 * the condition as one sentence ("Braucht noch 4 Pflanzen oder 28 Tage."), and the chevron, because a row opens the lock
 * page (SG-TOUCH-02). The words of the state, "Noch gesperrt", are the heading of the group. Renders nothing while nothing is
 * locked, so an account in style "many" sees exactly what it saw before (FR-ONB-06). Switched-off functions and, in calm mode,
 * the achievement functions never appear (FR-ONB-03, US-ACH-08), and a function that works never does (FR-ONB-04). With `only`
 * the rows of a destination show the locked parts inside it (AI access, the achievement sections), same look.
 */
export function LockedRows(props: {
  only?: readonly string[];
  /**
   * Inside its own layer the layer title names the part, so the heading is only for screen readers (US-QS-18, A-05), and
   * the rows page by the free height of the layer instead of scrolling it (US-QS-15, issue 1156).
   */
  inLayer?: boolean;
}) {
  const { only, inLayer } = props;
  const locked = useUnlocks()
    .entries.filter(isShownLocked)
    .filter((e) => !only || only.includes(e.id));
  if (locked.length === 0) return null;
  // Inside a destination (`only`) the rows sit below the heading of their part: one level down, one id per place.
  const level = only ? 3 : 2;
  if (!inLayer)
    return (
      <GroupedList label={t("locked.title")} level={level}>
        {locked.map((e) => (
          <LockedRow key={e.id} entry={e} />
        ))}
      </GroupedList>
    );
  const id = only ? `locked-title-${only.join("-")}` : "locked-title";
  const Heading = only ? "h3" : "h2";
  return (
    <section aria-labelledby={id} className="flex min-h-0 flex-1 flex-col gap-2">
      <Heading id={id} className="sr-only">
        {t("locked.title")}
      </Heading>
      <ScrollEntries
        items={locked}
        pageSize={PAGE_SIZE}
        label={t("locked.title")}
        listClassName={ROW_GROUP}
        getKey={(e) => e.id}
        renderItem={(e) => <LockedRow entry={e} bare />}
      />
    </section>
  );
}

/**
 * One locked function: its name and the condition as a sentence; it opens the lock page, so the chevron stands at its trailing
 * edge (US-ONB-05, SG-TOUCH-02, issue 2389). The row has no action of its own.
 */
function LockedRow(props: { entry: UnlockEntry; bare?: boolean }) {
  const { entry: e } = props;
  const sentence = lockSentence(e);
  return (
    <GroupedRow
      {...(props.bare ? { bare: true } : {})}
      to={lockAddress(e.id)}
      title={functionName(e.id)}
      {...(sentence ? { meta: sentence } : {})}
    />
  );
}
