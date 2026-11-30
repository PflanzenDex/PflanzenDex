import { accountKey, useRepeatKey, newRepeatKey } from "@/shared/data";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveHint, type NoteOccasion } from "../hint-api";

type Token = () => Promise<string | undefined>;

/**
 * What a note stores (US-ONB-07, DM-ONB-03): showing it is recorded once (it starts the 7 days); `close` stores the dismissal
 * per account and calls `onGone` when it is stored, and a refusal is said (`failed`, P-10).
 *
 * `decided` is the number of cards its deck has decided so far (US-ENT-01, US-TAU-02). Each new decision dismisses the note
 * with the same save, until one is stored: a refusal keeps the note and says so, and the next decision or the close icon tries
 * again. The two writes never run unordered: the dismissal waits for the shown mark that is on its way, so the stored state
 * cannot fall back to "shown". A card decided before the note was there (`early`) means the keeper never saw it: the note is
 * not shown, no shown mark is stored, and only the dismissal is, in one save.
 */
export function useHintSave(props: {
  api: string;
  token: Token;
  occasion: NoteOccasion;
  onGone: () => void;
  decided: number;
}) {
  const { api, token, occasion, onGone, decided } = props;
  const [failed, setFailed] = useState(false);
  const [early] = useState(decided > 0);
  const keys = useRepeatKey();
  const shown = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    if (early) return;
    shown.current = (async () => {
      const t = await token();
      // A per-send key: the view mark is silent and idempotent (DM-ONB-03).
      if (t) await saveHint(api, t, { occasion, state: "shown" }, { key: newRepeatKey() });
    })().catch(() => undefined);
  }, [api, token, occasion, early]);
  /** Stores the dismissal and lets the note go when it is stored; `false` when it was refused. */
  const dismiss = useCallback(async () => {
    const t = await token();
    const r = t
      ? await keys.run(
          (key) => saveHint(api, t, { occasion, state: "dismissed" }, { key }),
          accountKey(`dismiss:${occasion}`),
        )
      : null;
    if (r?.ok) onGone();
    return r?.ok === true;
  }, [api, token, occasion, keys, onGone]);
  const tried = useRef(0);
  const busy = useRef(false);
  useEffect(() => {
    if (decided === 0 || tried.current === decided || busy.current) return;
    tried.current = decided;
    busy.current = true;
    void (async () => {
      await shown.current;
      const stored = await dismiss();
      busy.current = false;
      // A note nobody saw has nothing to say; a shown one keeps and says that the save failed (P-10).
      if (!stored && !early) setFailed(true);
    })();
  }, [decided, dismiss, early]);
  return {
    early,
    failed,
    close: () => void dismiss().then((stored) => !stored && setFailed(true)),
  };
}
