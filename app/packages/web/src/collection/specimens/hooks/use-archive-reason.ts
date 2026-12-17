import { useCallback } from "react";
import { entityKey, useRepeatKey, type ApiError } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Say } from "@/shared/platform/announcer/use-say";
import { setArchivedReason } from "../../archived/archived-api";
import { SIGN_IN, type Token } from "./use-collection";
import table from "../../archived/archived.de.json";

const t = texts(table);

/**
 * What the archive says when a reason is set, changed or cleared (US-BES-07, issue 1977): the live region says the result once
 * (SG-FEED-04), the page shows it in place.
 */
export const reasonResult = (name: string, reason: string | null): string =>
  reason === null ? t("reasonCleared", { name }) : t("reasonSet", { name, reason });

/**
 * "Grund angeben" on the page of an archived plant: sets, changes or clears the reason of the plant through its operation (P-03).
 * It resolves with `true` when the write worked; a refusal goes to `note`, which the page shows as an alert (SG-FEED-01, P-10),
 * and the control puts the stored reason back. `after` reloads the archive either way. The repeat-guard key names the chosen
 * reason, so a changed pick is a new write and a repeated one the same (US-QS-03).
 */
export function useArchiveReason(w: {
  api: string;
  token: Token;
  after: () => void;
  note: (id: string, error: ApiError | null) => void;
  say: Say;
}) {
  const { api, token, after, note, say } = w;
  const keys = useRepeatKey();
  return useCallback(
    async (e: { id: string; name: string }, reason: string | null): Promise<boolean> => {
      note(e.id, null);
      const tok = await token();
      const r = tok
        ? await keys.run(
            (key) => setArchivedReason(api, tok, { id: e.id, reason }, { key }),
            entityKey("specimen", e.id, `archive-reason:${reason ?? "none"}`),
          )
        : { ok: false as const, error: SIGN_IN };
      note(e.id, r.ok ? null : r.error);
      after();
      if (r.ok) say(reasonResult(e.name, reason));
      return r.ok;
    },
    [api, token, after, note, say, keys],
  );
}
