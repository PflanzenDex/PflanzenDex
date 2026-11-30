import { accountKey, useRepeatKey, newRepeatKey } from "@/shared/data";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveHint, type NoteOccasion } from "../hint-api";

type Token = () => Promise<string | undefined>;

/**
 * What a note stores (US-ONB-07, DM-ONB-03): showing it is recorded once (it starts the 7 days); `close` stores the dismissal
 * per account and calls `onGone` when it is stored, `failed` says that a dismissal the keeper asked for was refused (P-10).
 * `decided` (a card of the deck was decided, US-ENT-01, US-TAU-02) dismisses the note once with the same save, but quietly:
 * the keeper did not ask, so a refusal keeps the note and says nothing, and the close icon still tries again.
 */
export function useHintSave(props: {
  api: string;
  token: Token;
  occasion: NoteOccasion;
  onGone: () => void;
  decided: boolean;
}) {
  const { api, token, occasion, onGone, decided } = props;
  const [failed, setFailed] = useState(false);
  const keys = useRepeatKey();
  useEffect(() => {
    void (async () => {
      const t = await token();
      // A per-send key: the view mark is silent and idempotent (DM-ONB-03).
      if (t) await saveHint(api, t, { occasion, state: "shown" }, { key: newRepeatKey() });
    })();
  }, [api, token, occasion]);
  const dismiss = useCallback(
    async (quiet: boolean) => {
      const t = await token();
      const r = t
        ? await keys.run(
            (key) => saveHint(api, t, { occasion, state: "dismissed" }, { key }),
            accountKey(`dismiss:${occasion}`),
          )
        : null;
      if (r?.ok) onGone();
      else if (!quiet) setFailed(true);
    },
    [api, token, occasion, keys, onGone],
  );
  const sent = useRef(false);
  useEffect(() => {
    if (!decided || sent.current) return;
    sent.current = true;
    void dismiss(true);
  }, [decided, dismiss]);
  return { failed, close: () => void dismiss(false) };
}
