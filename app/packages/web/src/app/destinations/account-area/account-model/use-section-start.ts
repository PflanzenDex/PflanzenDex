import { useEffect, useRef } from "react";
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
  const { state } = useLocation();
  const type = useNavigationType();
  const resumed = (state as Record<string, unknown> | null)?.[RESUME_PLACE] === true;
  const brought = useRef(type !== "POP" && resumed ? id : null);
  useEffect(() => {
    if (byDefault || brought.current === id) return;
    const heading = document.getElementById(id);
    heading?.setAttribute("tabindex", "-1");
    heading?.focus();
    if (title) announcer?.announce(title);
  }, [id, title, announcer, byDefault]);
}
