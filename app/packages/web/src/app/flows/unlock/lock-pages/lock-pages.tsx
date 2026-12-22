import { useCallback, type ReactNode } from "react";
import { useLocation } from "react-router";
import type { TodayItem, TodayTarget } from "@pflanzendex/core";
import {
  SheetNoticeContext,
  type SheetNotice,
} from "@/shared/patterns/responsive/layer-sheet/layer-host/layer-host";
import { lockPageState } from "@/shared/patterns/navigation/pushed-page/lock-page-state";
import { texts } from "@/shared/lib/text-rules/texts";
import { purposeOf } from "../../onboarding/function-overview/function-layer/function-purposes";
import { UnlockPage } from "../unlock-page/unlock-page";
import { isShownLocked, lockAddress, lockLine, lockSentence } from "../model/unlock-texts";
import { useUnlocks } from "../model/unlocks/unlocks";

import table from "./lock-pages.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/** A function that is not open yet shows its lock page at its own address, never a blank page (US-ONB-05, FR-ONB-02). */
export function useLockPages(api: string, token: Token) {
  const locked = useUnlocks().entries.filter(isShownLocked);
  const ids = new Set(locked.map((e) => e.id));
  return {
    page: (id: string) =>
      ids.has(id) ? <UnlockPage api={api} token={token} id={id} /> : undefined,
    /** What a locked row of the function says outside the lists of locked rows: what it is for and what is missing. */
    lock: (id: string) => {
      const entry = locked.find((e) => e.id === id);
      return entry ? { purpose: purposeOf(id), condition: lockSentence(entry) } : undefined;
    },
  };
}

/**
 * Whether a part of a page that belongs to the function may not be drawn yet (US-ONB-05, US-QS-32): the function is locked for
 * the account, or the lock states are not there yet, so nothing is fetched for a function that may turn out to be locked. The
 * news of friends on "Heute" is one; while it stays out, its layer address shows the lock line (`LockNotices`). When the lock
 * states cannot be loaded they are no reason to hold a part back: the lock is information, never a permission (FR-ONB-04).
 */
export function useFunctionLocked(id: string): boolean {
  const { status, entries } = useUnlocks();
  return status === "pending" || entries.some((e) => e.id === id && isShownLocked(e));
}

/** The function a task of "Heute" leads into, by its target, where that function is staged by the registry (F-0099). */
const TASK_FUNCTION: Partial<Record<TodayTarget, string>> = {
  wishlist: "wishlist",
  equipment: "equipment",
};

/**
 * Whether a task of "Heute" leads into a function that is still locked for the account (US-QS-32, F-0099, owner answer Q06):
 * "Nachschub" sends the keeper to the wishlist, so until the wishlist is introduced no such task shows, and the page never
 * says "locked" in one place and "go there" in another. The check follows the registry (`locked` and announced), not the list of
 * the functions that are held back: the task is a push toward a function, and a function that is not introduced yet gets none.
 * While the lock states are on their way those tasks wait, so none shows and then leaves; when they cannot be loaded no task
 * is held back (the lock is information, never a permission, FR-ONB-04).
 */
export function useWithheldTasks(): (item: Pick<TodayItem, "target">) => boolean {
  const { status, entries } = useUnlocks();
  return useCallback(
    (item) => {
      const id = TASK_FUNCTION[item.target];
      if (id === undefined) return false;
      if (status === "pending") return true;
      return entries.some((e) => e.id === id && e.state === "locked" && e.announced);
    },
    [status, entries],
  );
}

/**
 * The layers whose id differs from the id of the function they belong to (US-QS-32, F-0103): "Neu bei Freunden"
 * (`?sheet=news`) is a part of "Freunde". Every other layer is named like its function (`?sheet=anniversaries`).
 */
const LAYER_FUNCTION: Readonly<Record<string, string>> = { news: "friends" };

/**
 * The layer address of a locked function shows its lock line, not the notice of an unknown address (US-QS-32, SG-NAV-09,
 * SG-STATE-04, F-0103, issue 1902): what the function does, the condition that opens it, and the way to the lock page.
 * A layer is named like its function (`?sheet=anniversaries`) or has its function in `LAYER_FUNCTION` (`?sheet=news`
 * belongs to "Freunde"); the frame asks this lookup before it says "unknown".
 */
export function LockNotices({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation();
  const from = pathname + search;
  const { entries } = useUnlocks();
  const lookup = useCallback(
    (sheet: string): SheetNotice | null => {
      const id = Object.hasOwn(LAYER_FUNCTION, sheet) ? LAYER_FUNCTION[sheet] : sheet;
      const entry = entries.find((e) => e.id === id && isShownLocked(e));
      if (!entry) return null;
      const purpose = purposeOf(entry.id);
      return {
        title: lockLine(entry),
        ...(purpose ? { description: purpose } : {}),
        action: { label: t("unlock"), to: lockAddress(entry.id), state: lockPageState(from) },
      };
    },
    [entries, from],
  );
  return <SheetNoticeContext.Provider value={lookup}>{children}</SheetNoticeContext.Provider>;
}
