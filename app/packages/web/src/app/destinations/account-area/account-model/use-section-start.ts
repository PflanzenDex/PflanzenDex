import { useEffect, useState } from "react";
import { useLocation, useNavigationType } from "react-router";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { RESUME_PLACE } from "@/shared/platform/routing/scroll-memory/tab-places";

/**
 * Focuses and announces the heading of a section that was opened (US-QS-17). A section a tab brings back (`RESUME_PLACE`,
 * SG-NAV-02) is left alone: the focus stays on the tab, and `RouteFocus` says the title. `byDefault` is the section that
 * opened by itself beside the index: nobody chose it, so it takes no focus either.
 */
export function useSectionStart(id: string, title: string | undefined, byDefault: boolean): void {
  const announcer = useAnnounce();
  const { pathname, state } = useLocation();
  const type = useNavigationType();
  const brought =
    type !== "POP" && (state as Record<string, unknown> | null)?.[RESUME_PLACE] === true;
  // Decided once per address: a later step on it (a sheet) keeps the answer, another address asks anew. The view stays
  // mounted from section to section, so the answer of its first mount does not hold.
  const [arrival, setArrival] = useState({ pathname, brought });
  if (arrival.pathname !== pathname) setArrival({ pathname, brought });
  useEffect(() => {
    if (byDefault || arrival.brought) return;
    const heading = document.getElementById(id);
    heading?.setAttribute("tabindex", "-1");
    heading?.focus();
    if (title) announcer?.announce(title);
  }, [id, title, announcer, byDefault, arrival.brought]);
}
