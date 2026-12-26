import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { DeletionAlert } from "../deletion-alert/deletion-alert";
import { day } from "./deletion-day";
import type { Deletion } from "./use-deletion/use-deletion";
import table from "./deletion-card.de.json";

const t = texts(table);

/**
 * The row of the account deletion in "Daten und Datenschutz" (US-ACC-04, Q-153, SG-BTN-03): a red "Konto löschen" that opens
 * one alert; with the state as its line when there is something to say. Once the deletion is requested it is the row
 * "Löschung zurücknehmen" with the date, which takes the request back at once (nothing is lost by it). A failed read of the
 * state shows no value here: the page says it and offers the retry (issue 2800).
 */
export function DeletionRow(props: { deletion: Deletion }) {
  const { state, act, open, setOpen, withdraw } = props.deletion;
  if (state?.requested)
    return (
      <GroupedRow
        onClick={withdraw}
        needsNetwork
        title={t("withdraw")}
        meta={t("pending", { date: day(state.dueAt) })}
      />
    );
  return (
    <>
      <GroupedRow
        tone="destructive"
        haspopup="dialog"
        expanded={open}
        onClick={() => {
          act.reset();
          setOpen(true);
        }}
        title={t("open")}
        meta={act.message ?? undefined}
      />
      <DeletionAlert open={open} onOpenChange={setOpen} act={act} />
    </>
  );
}
