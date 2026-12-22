import { useLocation } from "react-router";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { lockPageState } from "@/shared/patterns/navigation/pushed-page/lock-page-state";
import table from "../../flows.de.json";
import { functionName, isShownLocked, lockAddress, lockSentence } from "../model/unlock-texts";
import type { UnlockEntry } from "../model/unlock-api";
import { useUnlocks } from "../model/unlocks/unlocks";

const t = texts(table);

/**
 * The functions that are really held back, as flat grouped rows (US-ONB-05, US-QS-32, F-0099): the function's name, under it
 * the condition as one sentence ("Braucht noch 4 Pflanzen oder 28 Tage."), and the chevron, because a row opens the lock
 * page (SG-TOUCH-02). The words of the state, "Noch gesperrt", are the heading of the group. Renders nothing while nothing is
 * locked, so an account in style "many" sees exactly what it saw before (FR-ONB-06). Switched-off functions and, in calm mode,
 * the achievement functions never appear (FR-ONB-03, US-ACH-08), and a function that works never does (FR-ONB-04). With `only`
 * the rows of a destination show the locked parts inside it (AI access, the achievement sections), same look.
 */
export function LockedRows(props: { only?: readonly string[] }) {
  const { only } = props;
  const locked = useUnlocks()
    .entries.filter(isShownLocked)
    .filter((e) => !only || only.includes(e.id));
  if (locked.length === 0) return null;
  // Inside a destination (`only`) the rows sit below the heading of their part: one level down, one id per place.
  return (
    <GroupedList label={t("locked.title")} level={only ? 3 : 2}>
      {locked.map((e) => (
        <LockedRow key={e.id} entry={e} />
      ))}
    </GroupedList>
  );
}

/**
 * One locked function: its name and the condition as a sentence; it opens the lock page, so the chevron stands at its trailing
 * edge (US-ONB-05, SG-TOUCH-02, issue 2389). The row has no action of its own.
 */
function LockedRow(props: { entry: UnlockEntry }) {
  const { entry: e } = props;
  const { pathname, search } = useLocation();
  const sentence = lockSentence(e);
  return (
    <GroupedRow
      to={lockAddress(e.id)}
      linkState={lockPageState(pathname + search)}
      title={functionName(e.id)}
      {...(sentence ? { meta: sentence } : {})}
    />
  );
}
