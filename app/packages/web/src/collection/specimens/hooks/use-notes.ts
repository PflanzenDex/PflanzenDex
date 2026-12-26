import { useCallback, useMemo, useState } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { useSay } from "@/shared/platform/announcer/use-say";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { entityKey, useReload, type ApiError, useRepeatKey } from "../../../shared/data";
import { setSpecimenNotes } from "../model/specimens-api";
import { SIGN_IN } from "./use-collection";
import table from "../../plants-screen/plant-layers/plant-layer/plant-notes/plant-notes.de.json";

const translate = texts(table);

/** The cached read of the notes of one plant (US-BES-18). */
export const notesKey = (specimenId: string) => ["specimen-notes", specimenId];

/**
 * State and action for the private notes of one plant (US-BES-18). A save reads the notes again; the page shows the saved text
 * in place and the shared live region says what changed (P-09, SG-FEED-02, SG-FEED-04); a refusal comes back to the form, which
 * keeps the text (P-10).
 */
export function useNotes(access: PhotoAccess, plant: { id: string; name: string }) {
  const say = useSay();
  const [saving, setSaving] = useState(false);
  const { api, token } = access;
  const { id, name } = plant;
  // The key is memoized per plant: a new array each render would make `reload` and `send` new on every rerender.
  const queryKey = useMemo(() => notesKey(id), [id]);
  const reload = useReload(queryKey);
  const keys = useRepeatKey();

  const send = useCallback(
    async (notes: string): Promise<ApiError | null> => {
      setSaving(true);
      try {
        const credential = await token();
        if (!credential) return SIGN_IN;
        const r = await keys.run(
          (key) => setSpecimenNotes(api, credential, { id, notes }, { key }),
          // Set-state with free text (the notes): the operation only, the text is the body (US-QS-03).
          entityKey("specimen", id, "notes"),
        );
        if (!r.ok) return r.error;
        await reload();
        say(translate(r.value.notes === null ? "message.cleared" : "message.saved", { name }));
        return null;
      } finally {
        setSaving(false);
      }
    },
    [api, token, id, name, reload, keys, say],
  );

  return { saving, send };
}
