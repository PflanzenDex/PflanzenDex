import { entityKey, useRepeatKey } from "@/shared/data";
import { useCallback, useState } from "react";
import type { ApiError } from "../../../shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Say } from "@/shared/platform/announcer/use-say";
import { useSiblings } from "../../specimens/cards/use-card-pages";
import { markSpecimen } from "../../specimens/model/specimens-api";
import { SIGN_IN, type Token } from "../../specimens/hooks/use-collection";
import { useMarkUndo } from "./use-mark-undo";
import table from "./marker-form/marker-form.de.json";

const t = texts(table);

export type MarkTarget = {
  id: string;
  name: string;
  marker: string | null;
  speciesId: string;
  speciesName: string | null;
  speciesLatinName?: string | null;
};

/** The write of the marker operation, the one of the form and of its undo (P-03). */
function useMarkWrite(api: string, token: Token) {
  const keys = useRepeatKey();
  return useCallback(
    async (id: string, marker: string | null) => {
      const tok = await token();
      if (!tok) return { ok: false as const, error: SIGN_IN };
      const scope = entityKey("specimen", id, `marker:${marker ?? ""}`);
      return keys.run((key) => markSpecimen(api, tok, { id, marker }, { key }), scope);
    },
    [api, token, keys],
  );
}

/**
 * Whether emptying the marker would title two plants with the species name (US-BES-03): known for the active plants of the
 * species, read while the form of a marked plant is open. An archived one is refused by the server (`specimen.name_taken`).
 */
function useSpeciesTaken(api: string, token: Token, open: MarkTarget | null): boolean {
  const marked = open !== null && open.marker !== null;
  const { value } = useSiblings(api, token, open?.speciesId ?? "", marked);
  const title = open?.speciesName?.toLowerCase();
  return marked && (value ?? []).some((s) => s.id !== open.id && s.name.toLowerCase() === title);
}

export function useMarker(api: string, token: Token, after: () => void, say: Say) {
  const [open, setOpen] = useState<MarkTarget | null>(null);
  const write = useMarkWrite(api, token);
  const { offer, undo } = useMarkUndo(write, after, say);
  const send = useCallback(
    async (marker: string): Promise<ApiError | null> => {
      if (!open) return SIGN_IN;
      const r = await write(open.id, marker || null);
      if (!r.ok) return r.error;
      const said = t("renamed", { name: open.name, marker: r.value.name });
      // A save that changed nothing has nothing to take back.
      if (r.value.marker === open.marker) say(said);
      else offer({ id: open.id, name: r.value.name, marker: open.marker }, said);
      setOpen(null);
      after();
      return null;
    },
    [open, write, offer, after, say],
  );
  return { open, send, setOpen, speciesTaken: useSpeciesTaken(api, token, open), undo };
}
