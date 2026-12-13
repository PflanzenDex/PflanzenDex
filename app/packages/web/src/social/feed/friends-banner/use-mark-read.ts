import { useCallback, useEffect, useRef } from "react";
import type { Banner } from "@pflanzendex/core";
import { newRepeatKey } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { useToast } from "@/shared/patterns/states/toast/toast-provider/toast-provider";
import { markFeedSeen } from "../../api/feed-api";
import type { Token } from "./use-new-plants";
import table from "../../social.de.json";

const t = texts(table);

/** The copy the layer showed, with the connection state it showed it in. */
type Copy = { banner: Banner; offline: boolean };
type Mark = (copy: Copy) => Promise<void>;

/** The text of a failed mark: the keeper learns the plants stay new, and why when the server refused (P-10). */
const failureText = (error?: Parameters<typeof refusalText>[0]) =>
  error ? `${t("news.markFailed")} ${refusalText(error)}` : t("news.markFailed");

/**
 * The mark of the copy the layer showed (US-SOZ-06, owner decision P4-C3): once per `asOf`, online, and only a copy with new
 * plants. It goes up to that copy's `asOf`, so what became visible later stays new. A failed or refused mark resets the
 * guard, so a later close sends again, and a toast says so (P-10): the layer is closed when the mark fails, so no control
 * could show it (US-QS-32). The shared banner reloads after every attempt, so the tile still counts what is new.
 */
export function useMarkRead(deps: { api: string; token: Token; reload: () => void }): Mark {
  const { api, token, reload } = deps;
  const toast = useToast();
  const sent = useRef<string | null>(null);
  return useCallback<Mark>(
    async (copy) => {
      if (copy.offline || copy.banner.count === 0) return;
      const asOf = copy.banner.asOf;
      if (sent.current === asOf) return;
      sent.current = asOf;
      try {
        const tk = await token();
        // A per-send key: marking the news seen is idempotent (seen up to asOf), and a failure is retried by the next view.
        const r = tk ? await markFeedSeen(api, tk, asOf, { key: newRepeatKey() }) : null;
        if (r?.ok) return;
        sent.current = null;
        toast.show({ message: failureText(r && !r.ok ? r.error : undefined), kind: "error" });
      } catch {
        sent.current = null;
        toast.show({ message: failureText(), kind: "error" });
      } finally {
        reload();
      }
    },
    [api, token, reload, toast],
  );
}

/**
 * Marks what the layer showed as read when it closes, by Back, the close button or the backdrop (US-SOZ-06). Not on open.
 * An unmount while the layer is open (a tap on the bottom bar, a link out of the page) counts as a close too. StrictMode and
 * a re-run of the effects unmount and mount back to back, so an unmount only counts when it stays: the check waits a
 * microtask. Offline and copies without new plants are left to `mark`, which sends nothing for them.
 */
export function useMarkReadOnClose(
  mark: Mark,
  open: boolean,
  banner: Banner | null,
  offline: boolean,
) {
  const wasOpen = useRef(false);
  const onScreen = useRef<Copy | null>(null);
  const markRef = useRef(mark);
  useEffect(() => {
    markRef.current = mark;
  }, [mark]);
  useEffect(() => {
    if (open && banner) onScreen.current = { banner, offline };
  }, [open, banner, offline]);
  useEffect(() => {
    const was = wasOpen.current;
    wasOpen.current = open;
    if (!was || open) return;
    const copy = onScreen.current;
    onScreen.current = null;
    if (copy) void mark(copy);
  }, [open, mark]);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (!wasOpen.current) return;
      queueMicrotask(() => {
        if (mounted.current) return;
        const copy = onScreen.current;
        onScreen.current = null;
        wasOpen.current = false;
        if (copy) void markRef.current(copy);
      });
    };
  }, []);
}
