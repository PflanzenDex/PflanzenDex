import { useMemo, useState } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { usePlaceBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { EntryPicker, type PickedEntry } from "../entry-picker/entry-picker";
import { MergeConfirm } from "../merge-confirm/merge-confirm";
import table from "./merge-entries-page.de.json";

const t = texts(table);

/**
 * The page at `/review/merge-entries` (US-VAR-03): the reviewer picks the entry that goes and the one that stays, sees what
 * moves and confirms. The merge is final. Cultivar entries only; approved species are issue 1583.
 */
export function MergeEntriesPage(props: { api: string; token: () => Promise<string | undefined> }) {
  const { api, token } = props;
  const [from, setFrom] = useState<PickedEntry | null>(null);
  const [into, setInto] = useState<PickedEntry | null>(null);
  const back = usePlaceBack(t("back"), PATHS.review);
  const pair = useMemo(
    () => (from && into ? { fromId: from.id, intoId: into.id } : null),
    [from, into],
  );
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <FullView headingId="review-merge-title" title={t("title")} back={back}>
        <p className="m-0">{t("intro")}</p>
        <EntryPicker
          api={api}
          token={token}
          section={t("from.section")}
          searchLabel={t("from.search")}
          value={from}
          exclude={into?.id}
          onPick={setFrom}
        />
        <EntryPicker
          api={api}
          token={token}
          section={t("into.section")}
          searchLabel={t("into.search")}
          value={into}
          exclude={from?.id}
          onPick={setInto}
        />
        {pair && <MergeConfirm api={api} token={token} pair={pair} />}
      </FullView>
    </div>
  );
}
