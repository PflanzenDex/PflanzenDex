import { useCallback, type ReactNode } from "react";
import {
  SheetNoticeContext,
  type SheetNotice,
} from "@/shared/patterns/responsive/layer-sheet/layer-host/layer-host";
import { texts } from "@/shared/lib/text-rules/texts";
import { FUNCTION_PURPOSES } from "../../onboarding/function-overview/function-layer/function-purposes";
import { UnlockPage } from "../unlock-page/unlock-page";
import { isShownLocked, lockAddress, lockLine, lockMark } from "../model/unlock-texts";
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
    mark: (id: string) => {
      const entry = locked.find((e) => e.id === id);
      return entry ? lockMark(entry) : undefined;
    },
  };
}

/**
 * The layer address of a locked function shows its lock line, not the notice of an unknown address (US-QS-32, SG-NAV-09,
 * SG-STATE-04, F-0103, issue 1902): what the function does, the condition that opens it, and the way to the lock page.
 * A layer is named like its function (`?sheet=anniversaries`); the frame asks this lookup before it says "unknown".
 */
export function LockNotices({ children }: { children: ReactNode }) {
  const { entries } = useUnlocks();
  const lookup = useCallback(
    (sheet: string): SheetNotice | null => {
      const entry = entries.find((e) => e.id === sheet && isShownLocked(e));
      if (!entry) return null;
      const purpose = Object.hasOwn(FUNCTION_PURPOSES, entry.id)
        ? FUNCTION_PURPOSES[entry.id as keyof typeof FUNCTION_PURPOSES]
        : undefined;
      return {
        title: lockLine(entry),
        ...(purpose ? { description: purpose } : {}),
        action: { label: t("unlock"), to: lockAddress(entry.id) },
      };
    },
    [entries],
  );
  return <SheetNoticeContext.Provider value={lookup}>{children}</SheetNoticeContext.Provider>;
}
