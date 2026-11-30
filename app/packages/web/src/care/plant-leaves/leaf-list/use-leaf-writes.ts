import { useCallback, useState } from "react";
import {
  appendKey,
  entityKey,
  SIGN_IN,
  useRepeatKey,
  withConflictDismiss,
  type ApiError,
  type KeyScope,
  type Response,
  type WriteOptions,
} from "@/shared/data";
import { recordLeaf, removeLeaf, type LeafInput } from "../leaves-api";

type Token = () => Promise<string | undefined>;

/**
 * Sends one leaf write with a sign-in check; the caller gets the refusal (P-10), a success refreshes the list. `clear` is
 * how the caller removes its notice: a key conflict of a new leaf comes back with `dismiss`, which frees the key and
 * calls it (US-QS-03). `onOk` runs after a success and before the list reloads: the removed row is held in its place there
 * (SG-FEED-03), so the reload never shows the list without it.
 */
export function useLeafWrites(api: string, token: Token, specimenId: string, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const keys = useRepeatKey();
  const run = useCallback(
    async (
      write: (
        access: { api: string; token: string },
        opts: WriteOptions,
      ) => Promise<Response<unknown>>,
      scope: KeyScope,
      clear: () => void,
      onOk?: () => void,
    ) => {
      const current = await token();
      if (!current) return SIGN_IN;
      setBusy(true);
      const r = await keys.run((key) => write({ api, token: current }, { key }), scope);
      setBusy(false);
      if (r.ok) {
        onOk?.();
        onDone();
      }
      return r.ok ? null : withConflictDismiss(r.error, scope, clear);
    },
    [api, token, onDone, keys],
  );
  return {
    busy,
    // An append (a leaf is added to the plant): the operation only, the leaf's input is the body (US-QS-03).
    send: (input: LeafInput, clear: () => void, onOk?: () => void): Promise<ApiError | null> =>
      run(
        (access, opts) => recordLeaf(access, specimenId, input, opts),
        appendKey("specimen", specimenId, "leaf:record"),
        clear,
        onOk,
      ),
    remove: (leafId: string, clear: () => void, onOk?: () => void): Promise<ApiError | null> =>
      run(
        (access, opts) => removeLeaf(access, specimenId, leafId, opts),
        entityKey("specimen", specimenId, `remove:${leafId}`),
        clear,
        onOk,
      ),
  };
}
