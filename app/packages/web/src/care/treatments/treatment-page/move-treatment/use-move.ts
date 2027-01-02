import { useCallback, useRef, useState } from "react";
import type { TreatmentListRow } from "@pflanzendex/core";
import { entityKey, SIGN_IN, useInvalidate, useRepeatKey, type ApiError } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { useSay } from "@/shared/platform/announcer/use-say";
import { rescheduleTreatment } from "../../../shared/api/treatments-api";
import { TREATMENTS } from "../../../shared/api/query-keys";
import { dateText } from "../../../shared/text";
import table from "../treatment-page.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/**
 * Moves one open date (US-BEH-01): only this date, not the course it belongs to. A success says the new date and reads the
 * treatments again. A refusal stays at the form with the input (P-10); `settle`, called when the sheet has closed, then
 * reads the treatments again, as the refusal can mean that the list is out of date (done or deleted elsewhere).
 */
export function useMove(api: string, token: Token) {
  const keys = useRepeatKey();
  const say = useSay();
  const reload = useInvalidate(TREATMENTS);
  const [error, setError] = useState<ApiError | null>(null);
  const refused = useRef(false);

  const send = async (row: TreatmentListRow, date: string): Promise<boolean> => {
    const scope = entityKey("treatment", row.id, "reschedule");
    const t = await token();
    const r = t
      ? await keys.run((key) => rescheduleTreatment(api, t, { id: row.id, date }, { key }), scope)
      : { ok: false as const, error: SIGN_IN };
    setError(r.ok ? null : r.error);
    refused.current = !r.ok;
    if (!r.ok) return false;
    say(ui("move.said", { reason: row.reason, name: row.specimenName, date: dateText(date) }));
    reload();
    return true;
  };

  const settle = useCallback(() => {
    if (!refused.current) return;
    refused.current = false;
    setError(null);
    reload();
  }, [reload]);

  return { send, settle, error };
}
