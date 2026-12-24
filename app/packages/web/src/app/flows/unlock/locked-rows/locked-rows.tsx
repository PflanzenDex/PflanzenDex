import { useLocation } from "react-router";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { lockPageState } from "@/shared/patterns/navigation/pushed-page/lock-page-state";
import table from "../../flows.de.json";
import { purposeOf } from "../../onboarding/function-overview/function-layer/function-purposes";
import {
  functionName,
  isShownLocked,
  lockAddress,
  lockSentence,
  waitsOnlyForTime,
} from "../model/unlock-texts";
import type { UnlockEntry } from "../model/unlock-api";
import { useUnlocks } from "../model/unlocks/unlocks";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";

const t = texts(table);

/**
 * The functions that are really held back, as grouped rows (US-ONB-05, US-QS-32, F-0099), each in three levels (SG-LIST-04):
 * the function's name, what it does, and the condition as one sentence ("Braucht noch 4 Pflanzen oder 28 Tage."), with the
 * chevron, because a row opens the lock page (SG-TOUCH-02, SG-STATE-04). The full page `/today/locked` says in the headings
 * how its rows open (Q-53): first those that plants can open, then those that only wait; a group without rows does not show.
 * With `only` the rows of a destination show the locked parts inside it (AI access, the achievement sections) under the one
 * heading "Noch gesperrt". Renders nothing while nothing is locked, so an account in style "many" sees exactly what it saw
 * before (FR-ONB-06). Switched-off functions and, in calm mode, the achievement functions never appear (FR-ONB-03,
 * US-ACH-08), and a function that works never does (FR-ONB-04).
 */
export function LockedRows(props: { only?: readonly string[] }) {
  const { only } = props;
  const locked = useUnlocks()
    .entries.filter(isShownLocked)
    .filter((e) => !only || only.includes(e.id));
  if (locked.length === 0) return null;
  // Inside a destination (`only`) the rows sit below the heading of their part: one level down, one heading.
  if (only) return <LockedGroup label={t("locked.title")} level={3} entries={locked} />;
  // A function that only time opens is marked "Bald" (`lockMark`) and listed under time.
  const groups = [
    { label: t("locked.group.plants"), entries: locked.filter((e) => !waitsOnlyForTime(e)) },
    { label: t("locked.group.time"), entries: locked.filter((e) => waitsOnlyForTime(e)) },
  ].filter((g) => g.entries.length > 0);
  return (
    <PageSections>
      {groups.map((g) => (
        <LockedGroup key={g.label} label={g.label} level={2} entries={g.entries} />
      ))}
    </PageSections>
  );
}

function LockedGroup(props: { label: string; level: 2 | 3; entries: readonly UnlockEntry[] }) {
  return (
    <GroupedList label={props.label} level={props.level}>
      {props.entries.map((e) => (
        <LockedRow key={e.id} entry={e} />
      ))}
    </GroupedList>
  );
}

/**
 * One locked function: its name, its purpose and the condition as a sentence; it opens the lock page, so the chevron stands
 * at its trailing edge (US-ONB-05, SG-TOUCH-02, issue 2389). The row has no action of its own.
 */
function LockedRow(props: { entry: UnlockEntry }) {
  const { entry: e } = props;
  const { pathname, search } = useLocation();
  const purpose = purposeOf(e.id);
  const sentence = lockSentence(e);
  return (
    <GroupedRow
      to={lockAddress(e.id)}
      linkState={lockPageState(pathname + search)}
      title={functionName(e.id)}
      {...(purpose ? { body: purpose } : {})}
      {...(sentence ? { meta: sentence } : {})}
    />
  );
}
