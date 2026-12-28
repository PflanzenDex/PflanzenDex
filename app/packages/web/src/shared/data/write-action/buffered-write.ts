import { useLayoutEffect, useRef, useState } from "react";
import type { useAnnounce } from "@/shared/platform/announcer/context";
import type { QueuedRequest, WriteOptions } from "../api";

/** Offline only: told `true` once a write waits in the buffer, `false` when its delivery is refused later. */
export type OnBuffered = (waits: boolean) => void;

/** What one tap on "save" takes to its write (US-QS-10): `onBuffered` goes to `run`, `stays` is asked once it is saved. */
export type SaveTap = {
  onBuffered: OnBuffered;
  /**
   * `true` while the form of the tap still shows what was sent. A closed sheet, a sheet opened again and input typed since
   * do not: the delivery then closes and empties nothing (US-QS-32).
   */
  stays: () => boolean;
};

/**
 * The buffer of one write while offline (US-QS-10): `send` goes into the options of the write, and `took` says afterwards
 * whether the write went to the buffer, so its result is the buffer's to say.
 */
export function bufferOf(
  announcer: ReturnType<typeof useAnnounce>,
  write: { token: () => Promise<string | undefined>; success: string; after: () => void },
  onBuffered: OnBuffered | undefined,
) {
  const held: { took: boolean; send?: WriteOptions["buffer"] } = { took: false };
  if (!announcer) return held;
  const stored = onBuffered && (() => onBuffered(true));
  held.send = (request: QueuedRequest) => {
    held.took = true;
    return announcer.buffer({ ...write, request, stored });
  };
  return held;
}

/**
 * A save tapped without a network waits in the buffer (US-QS-10): the form's values are entered then, so closing it asks
 * no question for them (US-QS-32). `values` are the input as one string: changed afterwards, or refused at delivery, it
 * is unsaved input again. `onBuffered` goes to `run` of the write. A form that empties or resets its fields once the
 * write is delivered calls `onBuffered(false)` there, so the same values typed again are unsaved input. A write that
 * another component runs gets `tap()` from the form, so its delivery leaves alone what the keeper does by then.
 */
export function useBufferedInput(values: string) {
  const [taken, setTaken] = useState<string | null>(null);
  // What the form shows now; `null` once it is gone.
  const shown = useRef<string | null>(values);
  useLayoutEffect(() => {
    shown.current = values;
    return () => {
      shown.current = null;
    };
  });
  const onBuffered: OnBuffered = (waits) => setTaken(waits ? values : null);
  return {
    buffered: taken === values,
    onBuffered,
    tap: (): SaveTap => ({ onBuffered, stays: () => shown.current === values }),
  };
}
