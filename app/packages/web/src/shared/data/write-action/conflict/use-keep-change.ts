import { useRef, useState } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { isKeyConflict, type ApiError } from "../../api";
import table from "../write-action.de.json";

const t = texts(table);

/** The control "Änderung sichern" of a key-conflict banner: its label and what a tap does. It writes at once (US-QS-30). */
export type KeepAction = { label: string; onClick: () => void; needsNetwork: true };

/**
 * "Änderung sichern" beside "Hinweis schließen" of a key-conflict banner (US-QS-03, #2460, #2461). A key conflict means:
 * an earlier write under the key is saved, and the keeper's changed input is not. Where the saved result can take the
 * change through the operations that exist (a measurement is corrected, a plant gets its setters), the screen passes
 * `keep`; where it cannot, the screen passes none, and the banner stays dismiss-only. Every other refusal gets no control.
 *
 * `keep` runs the change under a fresh key and answers `null` when it is saved (the screen then closes the banner and
 * frees the key of the conflicted write), or the text of what is not saved. The text shows below the refusal, for this
 * refusal only, and the banner stays, so the input and the way back are kept (P-10). A second tap while `keep` runs
 * does nothing, so one change is never sent twice.
 */
export function useKeepChange(
  refusal: ApiError | null,
  keep: (() => Promise<string | null>) | undefined,
): { action: KeepAction | undefined; problem: string | null } {
  const [result, setResult] = useState<{ for: ApiError; text: string } | null>(null);
  const running = useRef(false);
  if (!refusal || !keep || !isKeyConflict(refusal)) return { action: undefined, problem: null };
  const onClick = () => {
    if (running.current) return;
    running.current = true;
    void keep()
      .then((text) => setResult(text === null ? null : { for: refusal, text }))
      .finally(() => {
        running.current = false;
      });
  };
  return {
    action: { label: t("keep"), onClick, needsNetwork: true },
    problem: result?.for === refusal ? result.text : null,
  };
}
