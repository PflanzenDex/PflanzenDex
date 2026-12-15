import { entityKey, useRepeatKey, type ApiError } from "@/shared/data";
import { useCallback, useRef, useState } from "react";
import type { SpecimenCard } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import type { Say } from "@/shared/platform/announcer/use-say";
import { archiveSpecimen, restoreSpecimen } from "../../archived/archived-api";
import { SIGN_IN, type Token } from "./use-collection";
import table from "../../archived/archived.de.json";

const t = texts(table);

type SpecimenName = { id: string; name: string };

/**
 * What `archive` resolves with: `null` when the write worked (the hold is set), the refusal of a failed write, or `"already_running"`
 * when the same plant is being archived already: that call sends nothing and the caller does nothing either, so a double tap
 * leaves a page once (US-QS-03).
 */
export type ArchiveResult = ApiError | "already_running" | null;

/**
 * Restores one plant through the restore operation (P-03); `note` gets the refusal of a failure, which the page shows as an
 * alert with the text of its code (P-10, SG-FEED-01), and `null` when a new try starts or works. The list reloads either way.
 * Returns whether the restore worked.
 */
function useRestoreOf(
  api: string,
  token: Token,
  after: () => void,
  note: (error: ApiError | null) => void,
) {
  const keys = useRepeatKey();
  return useCallback(
    async (e: SpecimenName): Promise<boolean> => {
      note(null);
      const tok = await token();
      const r = tok
        ? await keys.run(
            (key) => restoreSpecimen(api, tok, e.id, { key }),
            entityKey("specimen", e.id, "restore"),
          )
        : { ok: false as const, error: SIGN_IN };
      if (!r.ok) note(r.error);
      after();
      return r.ok;
    },
    [api, token, after, note, keys],
  );
}

/**
 * Archiving and restoring (US-BES-07, issues 2436 and 1977). "Pflanze archivieren" archives at once, with no form and no
 * question (SG-SHEET-05, SG-SHEET-06): the web sends no reason, so it states no fact the keeper did not give (P-08); the
 * archive shows "Grund unbekannt". The plant leaves the list, and its place holds the row "„Name“ archiviert · Rückgängig" for
 * `UNDO_MS` (`held`, SG-FEED-01, SG-FEED-03); the result is said to the live region (SG-FEED-04), and "Rückgängig" runs the
 * restore operation (P-03). A refused archive resolves with its refusal, which the page of the plant shows as an alert (P-10).
 * `after` reloads the list after every write. Restoring from the section "Archiv" stays a row action of its own: the plant
 * shows in the list and the live region says it. The refusal of a restore (also the undo) is `refusal`, which the list shows as an
 * alert until `dismissRefusal` (P-10); no write shows a toast (SG-FEED-01, US-QS-32).
 */
export function useArchive(api: string, token: Token, after: () => void, say: Say) {
  const keys = useRepeatKey();
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const restoreOf = useRestoreOf(api, token, after, setRefusal);
  const undoing = useUndo<SpecimenCard>();
  const { held, hold, release } = undoing;
  // The plants whose archive write runs: a second tap on the same plant does not send a second write.
  const running = useRef(new Set<string>());

  /** The undo of the row: the plant is back in the list, which says the result in place; the announcer says it once. */
  const undo = useCallback(
    async (e: SpecimenName) => {
      const restored = await restoreOf(e);
      if (!restored) return;
      release(e.id);
      say(t("restored", { name: e.name }));
    },
    [restoreOf, release, say],
  );

  /**
   * Archives the plant at once. `index` is the place of the plant in the list the keeper left: the row with its undo takes it.
   * Resolves with the refusal, `"already_running"` for a second call while the first runs, or `null` when the write worked (the hold
   * is set before the list reloads).
   */
  const archive = useCallback(
    async (card: SpecimenCard, index: number): Promise<ArchiveResult> => {
      if (running.current.has(card.id)) return "already_running";
      running.current.add(card.id);
      try {
        const tok = await token();
        const r = tok
          ? await keys.run(
              (key) => archiveSpecimen(api, tok, { id: card.id }, { key }),
              // Set-state without a chosen value: the operation only (US-QS-03).
              entityKey("specimen", card.id, "archive"),
            )
          : { ok: false as const, error: SIGN_IN };
        if (!r.ok) return r.error;
        hold(
          [{ key: card.id, group: card.id, item: card, index, undoable: true }],
          t("archived", { name: card.name }),
        );
        after();
        return null;
      } finally {
        running.current.delete(card.id);
      }
    },
    [api, token, keys, hold, after],
  );

  const restore = useCallback(
    async (e: SpecimenName) => {
      // The plant is back in the list, which shows the result in place; the announcer says it once (SG-FEED-04, US-QS-32).
      if (await restoreOf(e)) say(t("restored", { name: e.name }));
    },
    [restoreOf, say],
  );
  const dismissRefusal = useCallback(() => setRefusal(null), []);

  return { archive, restore, undo, held, refusal, dismissRefusal };
}
