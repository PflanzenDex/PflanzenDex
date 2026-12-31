import { useCallback, useState } from "react";
import type { VariegationEventRow } from "@pflanzendex/core";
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
import {
  correctEvent,
  recordEvent,
  removeEvent,
  type EventAccess,
  type EventInput,
} from "../variegation-api";

type Token = () => Promise<string | undefined>;
type Write<T> = (access: EventAccess, options: WriteOptions) => Promise<Response<T>>;
/** What a write returns: the refusal, or the value the server answered with. */
export type WriteResult<T> = { error: ApiError } | { error: null; value: T };

/**
 * Sends one write of a variegation event with a sign-in check (US-VAR-07): the caller gets the refusal and keeps it in view
 * (P-10), a success reloads the list. A key conflict of a new event comes back with `dismiss`, which frees the key and calls
 * `clear` (US-QS-03).
 */
function useRun(api: string, token: Token, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const keys = useRepeatKey();
  const run = useCallback(
    async <T>(write: Write<T>, scope: KeyScope, clear: () => void): Promise<WriteResult<T>> => {
      const current = await token();
      if (!current) return { error: SIGN_IN };
      setBusy(true);
      const r = await keys.run((key) => write({ api, token: current }, { key }), scope);
      setBusy(false);
      if (!r.ok) return { error: withConflictDismiss(r.error, scope, clear) };
      onDone();
      return { error: null, value: r.value };
    },
    [api, token, onDone, keys],
  );
  return { busy, run };
}

export function useVariegationWrites(
  api: string,
  token: Token,
  specimenId: string,
  onDone: () => void,
) {
  const { busy, run } = useRun(api, token, onDone);
  return {
    busy,
    // An append (an event is added to the plant): the operation only, the input is the body (US-QS-03).
    record: (input: EventInput, clear: () => void): Promise<WriteResult<VariegationEventRow>> =>
      run(
        (access, options) => recordEvent(access, specimenId, input, options),
        appendKey("specimen", specimenId, "variegation:record"),
        clear,
      ),
    correct: (
      eventId: string,
      input: EventInput & { removePhoto: boolean },
      clear: () => void,
    ): Promise<WriteResult<VariegationEventRow>> =>
      run(
        (access, options) => correctEvent(access, { specimenId, eventId }, input, options),
        entityKey("specimen", specimenId, `correct:${eventId}`),
        clear,
      ),
    remove: (eventId: string, clear: () => void): Promise<WriteResult<unknown>> =>
      run(
        (access, options) => removeEvent(access, { specimenId, eventId }, options),
        entityKey("specimen", specimenId, `remove:${eventId}`),
        clear,
      ),
  };
}

export type VariegationWrites = ReturnType<typeof useVariegationWrites>;
