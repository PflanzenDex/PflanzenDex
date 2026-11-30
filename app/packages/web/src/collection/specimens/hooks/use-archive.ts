import { entityKey, useRepeatKey } from "@/shared/data";
import { useCallback, useRef } from "react";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { UNDO_MS } from "@/shared/feedback/undo-row/use-undo";
import {
  useToast,
  type ToastApi,
} from "@/shared/patterns/states/toast/toast-provider/toast-provider";
import type { Say } from "@/shared/platform/announcer/use-say";
import { archiveSpecimen, restoreSpecimen } from "../../archived/archived-api";
import { SIGN_IN, type Token } from "./use-collection";
import table from "../../archived/archived.de.json";

const t = texts(table);

type SpecimenName = { id: string; name: string };

/**
 * Restores one plant through the restore operation (P-03); the refusal of a failure is a toast with the text of its code
 * (P-10; the row has left the list, so no row can show it, d-194) and the list reloads either way. Returns whether the
 * restore worked.
 */
function useRestoreOf(api: string, token: Token, after: () => void, toast: ToastApi) {
  const keys = useRepeatKey();
  return useCallback(
    async (e: SpecimenName): Promise<boolean> => {
      const tok = await token();
      const r = tok
        ? await keys.run(
            (key) => restoreSpecimen(api, tok, e.id, { key }),
            entityKey("specimen", e.id, "restore"),
          )
        : { ok: false as const, error: SIGN_IN };
      if (!r.ok) toast.show({ message: refusalText(r.error), kind: "error" });
      after();
      return r.ok;
    },
    [api, token, after, toast, keys],
  );
}

/**
 * Archiving and restoring (US-BES-07, issue 2436). "Pflanze archivieren" archives at once, with no form and no question
 * (SG-SHEET-05, SG-SHEET-06): the web sends the reason "ohne Angabe", so it states no fact the keeper did not give (P-08). The
 * row leaves the list and has no place to show the result (DS-69), so a toast says "<Name> archiviert" with the action
 * "Rückgängig" for `UNDO_MS`, which runs the restore operation (P-03). A refused archive or restore is a toast with the
 * German text of its code (P-10). These toasts are the last ones of the app besides the failed mark of the news layer:
 * a plant that leaves its list has no row that could show the result (owner decision d-194, US-QS-32). `after` reloads the
 * list after every write. Restoring from the section "Archiv" stays a row action of its own, with its result as a toast.
 * The result of an undo is said to the live region (`say`) and shows in place, as the plant is back in its list.
 */
export function useArchive(api: string, token: Token, after: () => void, say: Say) {
  const keys = useRepeatKey();
  const toast = useToast();
  const restoreOf = useRestoreOf(api, token, after, toast);
  // The plants whose archive write runs: a second tap on the same plant does not send a second write.
  const running = useRef(new Set<string>());

  /** The undo of the toast: the plant is back in the list, which says the result in place; the announcer says it once. */
  const undo = useCallback(
    async (e: SpecimenName) => {
      if (await restoreOf(e)) say(t("restored", { name: e.name }));
    },
    [restoreOf, say],
  );

  /**
   * Archives the plant at once. `onArchived` runs after the write succeeded and before the list reloads: the plant layer
   * closes there, so it never shows a plant that has left the list.
   */
  const archive = useCallback(
    async (e: SpecimenName, onArchived?: () => void) => {
      if (running.current.has(e.id)) return;
      running.current.add(e.id);
      try {
        const tok = await token();
        const r = tok
          ? await keys.run(
              (key) => archiveSpecimen(api, tok, { id: e.id, reason: t("reason") }, { key }),
              // Set-state without a chosen value: the operation only (US-QS-03).
              entityKey("specimen", e.id, "archive"),
            )
          : { ok: false as const, error: SIGN_IN };
        if (!r.ok) {
          toast.show({ message: refusalText(r.error), kind: "error" });
          return;
        }
        onArchived?.();
        toast.show({
          message: t("archived", { name: e.name }),
          action: { label: t("undo"), onAction: () => void undo(e) },
          duration: UNDO_MS,
        });
        after();
      } finally {
        running.current.delete(e.id);
      }
    },
    [api, token, keys, toast, undo, after],
  );

  const restore = useCallback(
    async (e: SpecimenName) => {
      // The row leaves the archive: the toast is the visible result (SG-FEED-03; US-QS-32).
      if (await restoreOf(e)) toast.show({ message: t("restored", { name: e.name }) });
    },
    [restoreOf, toast],
  );

  return { archive, restore };
}
