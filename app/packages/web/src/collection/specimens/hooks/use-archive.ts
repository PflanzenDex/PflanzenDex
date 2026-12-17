import { entityKey, useRepeatKey, type ApiError } from "@/shared/data";
import { useCallback, useRef, useState } from "react";
import type { ArchivedEntry, SpecimenCard } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { useUndo, type Held, type Undo } from "@/shared/feedback/undo-row/use-undo";
import type { Say } from "@/shared/platform/announcer/use-say";
import { archiveSpecimen, restoreSpecimen } from "../../archived/archived-api";
import { useArchiveReason } from "./use-archive-reason";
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

/** The latest refusal of a write on a plant, by the id of the plant: the row of the plant shows it as an alert (SG-FEED-01, P-10). */
export type Refusals = Readonly<Record<string, ApiError>>;

function useRefusals() {
  const [refusals, set] = useState<Refusals>({});
  const note = useCallback(
    (id: string, error: ApiError | null) =>
      set((all) => {
        if (error === null)
          return id in all
            ? Object.fromEntries(Object.entries(all).filter(([key]) => key !== id))
            : all;
        return { ...all, [id]: error };
      }),
    [],
  );
  return [refusals, note] as const;
}

/**
 * A refused undo keeps its row for one more window, so the alert at the row is read before the row goes (P-10). The hold
 * says nothing again: the alert is read at once.
 */
function holdAgain<T>(held: readonly Held<T>[], hold: Undo<T>["hold"], key: string) {
  const h = held.find((x) => x.key === key);
  if (h) hold([{ ...h }], h.result, "");
}

/** The write of the archive operation: "Pflanze archivieren" and the undo of a restore (P-03). */
function useSend(api: string, token: Token) {
  const keys = useRepeatKey();
  return useCallback(
    async (id: string, reason?: string) => {
      const tok = await token();
      if (!tok) return { ok: false as const, error: SIGN_IN };
      return keys.run(
        (key) => archiveSpecimen(api, tok, reason === undefined ? { id } : { id, reason }, { key }),
        // Set-state without a chosen value: the operation only (US-QS-03).
        entityKey("specimen", id, "archive"),
      );
    },
    [api, token, keys],
  );
}

type Note = ReturnType<typeof useRefusals>[1];
type Send = ReturnType<typeof useSend>;

/** The restore operation (P-03): its refusal goes to the row of the plant, and the list reloads either way. */
function useRestoreOf(api: string, token: Token, after: () => void, note: Note) {
  const keys = useRepeatKey();
  return useCallback(
    async (e: SpecimenName): Promise<boolean> => {
      note(e.id, null);
      const tok = await token();
      const r = tok
        ? await keys.run(
            (key) => restoreSpecimen(api, tok, e.id, { key }),
            entityKey("specimen", e.id, "restore"),
          )
        : { ok: false as const, error: SIGN_IN };
      note(e.id, r.ok ? null : r.error);
      after();
      return r.ok;
    },
    [api, token, after, keys, note],
  );
}

/**
 * Restoring from the archive (US-QS-32, SG-FEED-03): the entry keeps its place in the archive as "„Name“ wiederhergestellt ·
 * Rückgängig" for `UNDO_MS` (`index` is where it stood; `restore` resolves with `true` once it is held, `false` for a refusal), and "Rückgängig" archives the plant again with the reason it had.
 */
function useRestoreFromArchive(w: {
  restoreOf: (e: SpecimenName) => Promise<boolean>;
  send: Send;
  note: Note;
  after: () => void;
  say: Say;
}) {
  const { restoreOf, send, note, after, say } = w;
  const { held, hold, release } = useUndo<ArchivedEntry>();
  const restore = useCallback(
    async (e: ArchivedEntry, index: number): Promise<boolean> => {
      if (!(await restoreOf(e))) return false;
      hold(
        [{ key: e.id, group: e.id, item: e, index, undoable: true }],
        t("restoredRow", { name: e.name }),
        t("restored", { name: e.name }),
      );
      return true;
    },
    [restoreOf, hold],
  );
  const undoRestore = useCallback(
    async (e: ArchivedEntry) => {
      note(e.id, null);
      const r = await send(e.id, e.archivedReason.trim() === "" ? undefined : e.archivedReason);
      note(e.id, r.ok ? null : r.error);
      after();
      if (!r.ok) return holdAgain(held, hold, e.id);
      release(e.id);
      say(t("archived", { name: e.name }));
    },
    [send, note, after, held, hold, release, say],
  );
  return { restore, undoRestore, restoredHeld: held };
}

/**
 * Archiving and restoring (US-BES-07, issues 2436 and 1977). "Pflanze archivieren" archives at once, with no form and no
 * question (SG-SHEET-05, SG-SHEET-06): the web sends no reason, so it states no fact the keeper did not give (P-08); the
 * archive shows "Grund unbekannt". The plant leaves the list, and its place holds the row "„Name“ archiviert · Rückgängig" for
 * `UNDO_MS` (`held`, SG-FEED-01, SG-FEED-03); the result is said to the live region (SG-FEED-04), and "Rückgängig" runs the
 * restore operation (P-03). A refused archive resolves with its refusal, which the page of the plant shows as an alert (P-10).
 * `after` reloads the list after every write. Restoring from the archive works the other way round (`restore`,
 * `undoRestore`, `restoredHeld`). `setReason` names the reason of an archived plant later ("Grund angeben", issue 1977). No
 * write shows a toast: the refusal of any of them is in `refusals`, by the id of the plant, for the row to show.
 */
export function useArchive(api: string, token: Token, after: () => void, say: Say) {
  const [refusals, note] = useRefusals();
  const send = useSend(api, token);
  const restoreOf = useRestoreOf(api, token, after, note);
  const fromArchive = useRestoreFromArchive({ restoreOf, send, note, after, say });
  const setReason = useArchiveReason({ api, token, after, note, say });
  const { held, hold, release } = useUndo<SpecimenCard>();
  // The plants whose archive write runs: a second tap on the same plant does not send a second write.
  const running = useRef(new Set<string>());

  /** The undo of the row: the plant is back in the list, which says the result in place; the announcer says it once. */
  const undo = useCallback(
    async (e: SpecimenName) => {
      if (!(await restoreOf(e))) return holdAgain(held, hold, e.id);
      release(e.id);
      say(t("restored", { name: e.name }));
    },
    [restoreOf, release, say, held, hold],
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
        const r = await send(card.id);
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
    [send, hold, after],
  );

  return { archive, undo, held, refusals, setReason, ...fromArchive };
}
