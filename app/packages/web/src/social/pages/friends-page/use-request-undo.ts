import { useCallback } from "react";
import type { FriendRequest } from "@pflanzendex/core";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { entityKey, useWriteAction } from "../../../shared/data";
import { withdrawFriendRequest } from "../../api/friends-api";
import { nameOf } from "../../parts/request-list/request-list";
import table from "../../social.de.json";

const tx = texts(table);
type Token = () => Promise<string | undefined>;

/**
 * The results of my requests for the undo window (US-SOZ-02 SR-9, SR-11, SR-12). A sent request stays in place with its
 * "Rückgängig" for 8 s; a withdraw names its result in the place of the row for the same time, without an undo, because the
 * code of the request is used (open question 5). The state lives on the page, so a reload of its data keeps it. `withdraw`
 * takes an open request back on both sides (SR-1); a refusal shows the German text of its code at the same place (P-10).
 * Each result is said once: the hold of the undo window says it (SR-12).
 */
export function useRequestUndo(api: string, token: Token, reload: () => void) {
  const undo = useUndo<FriendRequest>();
  const { hold } = undo;
  const { run, running } = useWriteAction(token, reload);
  const withdraw = useCallback(
    (request: FriendRequest, index: number) => {
      const done = tx("outgoing.withdrawn", { name: nameOf(request.otherName) });
      void run(
        async (t, opts) => {
          const r = await withdrawFriendRequest(api, t, request.id, opts);
          const result = r.ok ? done : refusalText(r.error);
          hold(
            [{ key: request.id, group: request.id, item: request, index, undoable: false }],
            result,
          );
          return r;
        },
        done,
        entityKey("friend", request.id, "withdraw"),
      );
    },
    [api, run, hold],
  );
  return { undo, withdraw, busy: running };
}

/** What the page and its layers take from `useRequestUndo`. */
export type RequestUndo = ReturnType<typeof useRequestUndo>;
