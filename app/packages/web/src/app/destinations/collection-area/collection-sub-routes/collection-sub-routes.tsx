import { Route } from "react-router";
import type { useLockPages } from "@/app/flows/unlock/lock-pages/lock-pages";
import { ImportPage, PrintLabelsPage, labelFormatProps } from "@/collection";
import { BatchPage } from "@/monitoring";
import {
  BATCH_PATH,
  IMPORT_PATH,
  LABELS_PATH,
} from "@/shared/patterns/navigation/navigation/navigation";

type Token = () => Promise<string | undefined>;

/**
 * The sub-pages of the Sammlung that a keeper switch turns off (US-BES-17, US-BES-18, US-BES-20): each page sends its
 * address to the collection while its switch is off (P-12), or shows the lock page of the function when it is locked.
 */
export function collectionSubRoutes(
  api: string,
  token: Token,
  locks: ReturnType<typeof useLockPages>,
) {
  return (
    <>
      <Route
        path={LABELS_PATH}
        element={
          locks.page("pot_labels") ?? (
            <PrintLabelsPage api={api} token={token} {...labelFormatProps()} />
          )
        }
      />
      <Route
        path={IMPORT_PATH}
        element={locks.page("csv_import") ?? <ImportPage api={api} token={token} />}
      />
      <Route
        path={BATCH_PATH}
        element={locks.page("batch_actions") ?? <BatchPage api={api} token={token} />}
      />
    </>
  );
}
