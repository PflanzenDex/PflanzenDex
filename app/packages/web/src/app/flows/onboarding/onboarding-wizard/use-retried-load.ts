import { useCallback, useEffect, useRef, useState } from "react";
import { useOnline } from "@/shared/platform/browser/network";
import type { ApiError } from "../../../../shared/data";

/** What a step of the onboarding loads, or the reason it could not. */
export type Loaded<T> = { ok: true; value: T } | { ok: false; error: ApiError };

/**
 * One load of the onboarding (US-ONB-01, US-ONB-02). `value` is `null` while it runs and after a failure, which comes with
 * its `error` (P-10); `retry` clears the error and loads again. Going back online while an error is held loads once more;
 * an error that arrives while the device is online waits for the press, so a refusal does not loop (issues 2098, 2127).
 * `load` keeps its identity while its inputs stay the same.
 */
export function useRetriedLoad<T>(load: () => Promise<Loaded<T>>, enabled: boolean) {
  const [value, setValue] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  // Counts the asks for a load: the first one, each retry, and a load whose inputs changed while it ran.
  const [asks, setAsks] = useState(0);
  // One load at a time: a load that still runs is not started again.
  const running = useRef(false);
  const online = useOnline();
  const wasOnline = useRef(online);

  const retry = useCallback(() => {
    setError(null);
    setAsks((n) => n + 1);
  }, []);

  // Only the moment the device comes back online counts: an error that arrives while it is online waits for a press.
  useEffect(() => {
    const back = online && !wasOnline.current;
    wasOnline.current = online;
    if (back && error !== null) retry();
  }, [online, error, retry]);

  useEffect(() => {
    if (!enabled || value !== null || error !== null || running.current) return;
    let current = true;
    running.current = true;
    void load().then((r) => {
      running.current = false;
      if (!current) {
        // The inputs changed while the load ran: its answer is not shown, and the current inputs are loaded instead.
        setAsks((n) => n + 1);
        return;
      }
      if (r.ok) setValue(() => r.value);
      else setError(r.error);
    });
    return () => {
      current = false;
    };
  }, [load, enabled, value, error, asks]);

  return { value, error, retry };
}
