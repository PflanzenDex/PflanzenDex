import type { TreatmentListRow } from "@pflanzendex/core";
import { useCallback } from "react";
import { useHeldWrite } from "@/shared/feedback/undo-row/use-held-write";
import { texts } from "@/shared/lib/text-rules/texts";
import { entityKey, useInvalidate, useRequest } from "../../../shared/data";
import { deleteTreatment, loadOpenTreatments } from "../../shared/api/treatments-api";
import { OPEN_KEY, TREATMENTS } from "../../shared/api/query-keys";
import table from "./treatment-page.de.json";

const ui = texts(table);
type Token = () => Promise<string | undefined>;

const named = (row: TreatmentListRow) => ({ reason: row.reason, name: row.specimenName });

/**
 * "Behandlung löschen" (US-BEH-01, US-QS-32, SG-FEED-03): the date leaves the list at once and its row says "Gelöscht ·
 * Rückgängig" for `UNDO_MS`. There is no undo on the server, so the request is sent only when the window ends or the keeper
 * leaves "Behandlungen" (`useHeldWrite`); offline it waits in the buffer like every quick tap (US-QS-30). A date that is done
 * meanwhile is refused and comes back with its reason (P-10); one that is gone already counts as deleted. The hook stays
 * mounted while the page of a treatment hands over to the list.
 */
export function useTreatmentDelete(api: string, token: Token) {
  const load = useCallback((t: string) => loadOpenTreatments(api, t), [api]);
  const open = useRequest({ queryKey: OPEN_KEY, token, load });
  return useHeldWrite<TreatmentListRow>(
    token,
    useInvalidate(TREATMENTS),
    {
      send: (tok, row, options) => {
        const label = ui("deleteWaiting", named(row));
        return deleteTreatment(api, tok, row.id, { ...options, label });
      },
      scope: (row) => entityKey("treatment", row.id, "delete"),
      done: "treatment.not_found",
      result: ui("deleted"),
      said: (row) => ui("deleteSaid", named(row)),
      undone: (row) => ui("deleteUndone", named(row)),
    },
    open.value ?? [],
  );
}

export type TreatmentDelete = ReturnType<typeof useTreatmentDelete>;
