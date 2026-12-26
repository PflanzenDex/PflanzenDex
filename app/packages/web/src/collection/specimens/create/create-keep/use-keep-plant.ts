import { useCallback, useRef } from "react";
import type { Specimen } from "@pflanzendex/core";
import { createKey, releaseRepeatKey, todayLocal, useRepeatKey } from "../../../../shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { SIGN_IN, type Token } from "../../hooks/use-collection";
import type { CreateInput } from "../create-input";
import { fieldNames, planKeep } from "./plan-keep";
import { runKeep } from "./run-keep";
import table from "./create-keep.de.json";

const t = texts(table);

/**
 * "Änderung sichern" of the key-conflict banner of a plant create (US-QS-03, #2461): the saved plant takes the keeper's form
 * through the setters that exist, only for the fields that differ, each under a fresh key. `keep` answers `null` when all
 * are saved (the create is then complete: `finish`, and the key of the conflicted create is free) or the text of the first
 * refusal with the fields not saved yet. The plant as the setters left it is kept, so a second tap sends what is open only;
 * `forget` drops it when the banner is dismissed.
 */
export function useKeepPlant(api: string, token: Token, finish: (specimen: Specimen) => void) {
  const keys = useRepeatKey();
  const progress = useRef<Specimen | null>(null);
  const keep = useCallback(
    async (saved: Specimen, input: CreateInput): Promise<string | null> => {
      const tok = await token();
      if (!tok) return refusalText(SIGN_IN);
      const base = progress.current?.id === saved.id ? progress.current : saved;
      const r = await runKeep(
        { api, token: tok, keys },
        base,
        planKeep(input, base, todayLocal()).steps,
      );
      progress.current = r.latest;
      if (!r.ok) return `${refusalText(r.error)} ${t("open", { fields: fieldNames(r.open) })}`;
      progress.current = null;
      releaseRepeatKey(createKey("specimen", "create"));
      finish(r.latest);
      return null;
    },
    [api, token, keys, finish],
  );
  const forget = useCallback(() => {
    progress.current = null;
  }, []);
  return { keep, forget };
}
