import { useCallback } from "react";
import { useAnnounce } from "./context";

/**
 * Says a result of a write. A `success` (default) goes to the shared live region; an `error` is not said at all: the
 * refusal shows in place, at the control or row that caused it, and its own alert is read at once (US-QS-32, SG-FEED-02).
 * The `kind` is there so the same function can serve as the `say` of `useWriteAction`, which tells it about both answers.
 */
export type Say = (message: string, kind?: "success" | "error") => void;

/**
 * Says the result of a write (US-QS-07, US-QS-32). A result is not a toast: the change shows in place (SG-FEED-01) and the
 * shared announcer says the text to screen readers (SG-FEED-04, DS-69). Without an announcer above (stories, isolated
 * tests) there is nobody to tell and nothing is said. The function is stable, so it can be passed to a write hook.
 */
export function useSay(): Say {
  const announcer = useAnnounce();
  return useCallback(
    (message, kind) => {
      if (kind === "error") return;
      announcer?.announce(message);
    },
    [announcer],
  );
}
