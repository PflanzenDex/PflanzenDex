import { useRef, useState } from "react";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { accountKey, SIGN_IN, useRepeatKey, type ApiError } from "../../../../shared/data";
import { undoStyleMany } from "../keeper-style-api";

type Token = () => Promise<string | undefined>;

/** The one place of the offer in the undo window of the shared hold (SG-FEED-03): a new switch replaces the last. */
const HOLD = "style-many";

/**
 * The undo of the switch to many (US-ONB-03, F-0313, SG-FEED-03): `offer` holds the ids the switch opened for the undo
 * window and says the result once through the live region; it ends by itself after 8 s. `undo` locks those functions again
 * and stores few; it runs once at a time, under the repeat key of its ids. A refusal stays in `error` and keeps the offer
 * for the rest of the window (P-10); a success calls `onUndone`, which says what is the case now.
 */
export function useStyleUndo(props: { api: string; token: Token }, onUndone: () => void) {
  const hold = useUndo<readonly string[]>();
  const [error, setError] = useState<ApiError | null>(null);
  const [undoing, setUndoing] = useState(false);
  const busy = useRef(false);
  const keys = useRepeatKey();
  const ids = hold.held.find((h) => h.key === HOLD)?.item ?? null;

  const offer = (opened: readonly string[], result: string) => {
    setError(null);
    hold.hold([{ key: HOLD, group: HOLD, item: opened, index: 0, undoable: true }], result);
  };
  const end = () => {
    setError(null);
    hold.release(HOLD);
  };
  const undo = async () => {
    if (ids === null || busy.current) return;
    busy.current = true;
    setUndoing(true);
    const tok = await props.token();
    const r = tok
      ? await keys.run(
          (key) => undoStyleMany(props.api, tok, ids, { key }),
          accountKey(`style:undo:${ids.join(",")}`),
        )
      : { ok: false as const, error: SIGN_IN };
    busy.current = false;
    setUndoing(false);
    if (!r.ok) return setError(r.error);
    end();
    onUndone();
  };
  return { offered: ids !== null, offer, end, undo, undoing, error };
}
