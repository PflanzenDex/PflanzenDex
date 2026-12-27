import { useCallback } from "react";
import { requestQueryFn, useQueryClient } from "../../shared/data";
import { loadGrowth } from "../achievements-api";
import { growthNoteText } from "./growth-moment-note/growth-moment-note";
import { growthKey } from "./use-growth-moments";

/**
 * Reads the growth note of the measurement just saved without a view that shows it (US-QS-08, issue 2323): the sheet that
 * saved has closed before the answer came (issue 2838). It joins a read of the same key that is on its way, or reads anew.
 * `null` in calm mode, without a note and on a read error: a side feature shows no error of its own.
 */
export function useReadGrowthNote(
  api: string,
  token: () => Promise<string | undefined>,
  specimenId: string,
): () => Promise<string | null> {
  const client = useQueryClient();
  return useCallback(async () => {
    try {
      const v = await client.fetchQuery({
        queryKey: growthKey(specimenId),
        queryFn: requestQueryFn(token, (t) => loadGrowth(api, t, specimenId)),
        staleTime: 0,
      });
      if (v.calmMode || typeof v.latest !== "object") return null;
      const moments = { latest: v.latest, records: new Set(v.records) };
      return growthNoteText({ moments, justSaved: true });
    } catch {
      return null;
    }
  }, [client, api, token, specimenId]);
}
