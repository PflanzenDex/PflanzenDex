import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { EverywhereError } from "../everywhere-error/everywhere-error";
import table from "../account-index.de.json";

const t = texts(table);

type Props = {
  onSignOut: () => void;
  onEverywhereSignOut: () => void;
  /** The error of the last "Abmelden" (US-ACC-01): the row stays, so a second press is the retry. */
  error?: string | undefined;
  /** The error of a failed "Auf allen Geräten abmelden": its retry repeats that sign-out (SG-STATE-03, issue 2065). */
  everywhereError?: string | undefined;
  /** "Auf allen Geräten abmelden" runs: the row says so and a press does nothing (US-ACC-01). */
  busy?: boolean | undefined;
};

/**
 * The last group of the index, alone at the end (Q-48, Q-154, issue 2053): "Abmelden" signs out at once and "Auf allen
 * Geräten abmelden" is the second row with one line on what it also signs out. No dialog asks first (SG-SHEET-04): a dialog is
 * for unsent changes only, which no device buffer holds yet. Both rows are red and carry no chevron, because they open nothing
 * (SG-COLOR-04, SG-TOUCH-02). A failure shows above the group in the one error tone and offers its retry in place.
 */
export function SignOutRows(props: Props) {
  const busy = props.busy === true;
  return (
    <>
      {props.error && <Banner variant="error">{props.error}</Banner>}
      {props.everywhereError && (
        <EverywhereError
          text={props.everywhereError}
          busy={busy}
          onRetry={props.onEverywhereSignOut}
        />
      )}
      <GroupedList>
        <GroupedRow tone="destructive" onClick={props.onSignOut} title={t("signOut.open")} />
        <GroupedRow
          tone="destructive"
          onClick={() => {
            if (!busy) props.onEverywhereSignOut();
          }}
          title={t("signOut.everywhere")}
          meta={busy ? t("signOut.everywhere.busy") : t("signOut.everywhere.meta")}
        />
      </GroupedList>
    </>
  );
}
