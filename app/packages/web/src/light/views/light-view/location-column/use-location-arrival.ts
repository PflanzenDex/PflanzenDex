import { useEffect, useState, type RefObject } from "react";
import { useLocation, useNavigationType, useSearchParams } from "react-router";
import { RESUME_PLACE } from "@/shared/platform/routing/scroll-memory/tab-places";
import { useIsMd } from "@/shared/platform/browser/use-breakpoint";

/** The history entries the page was shown on: an entry arrives once, however often the page mounts on it. */
const arrived = new Set<string>();

/**
 * Brings the keeper to the section "Standorte" when the address says `list=locations` (US-QS-19): "Standorte verwalten" on
 * the page of a plant, and the old address of the hints. Only on arrival: new data and a closed sheet leave the page where
 * it is, and Back, Forward and a return to the tab keep the place they remember (US-QS-14). A way inside the app also puts
 * the focus on the heading of the section; an address opened directly does not move the focus (US-QS-08).
 */
export function useLocationArrival(section: RefObject<HTMLElement | null>): void {
  const [params] = useSearchParams();
  const { key, state } = useLocation();
  const type = useNavigationType();
  const wide = useIsMd();
  const [arrival] = useState(() => ({
    wanted: params.get("list") === "locations",
    resumed: (state as Record<string, unknown> | null)?.[RESUME_PLACE] === true,
    // The first entry of a visit has the key "default"; every other `POP` is a Back or Forward.
    back: type === "POP" && key !== "default",
    inside: type !== "POP",
    wide,
    key,
  }));

  useEffect(() => {
    if (!arrival.wanted || arrival.resumed || arrival.back || arrived.has(arrival.key)) return;
    arrived.add(arrival.key);
    // One frame later: the route focus has recorded the opener of the page left by then, so Back can return to it.
    requestAnimationFrame(() => {
      const target = section.current;
      if (!target?.isConnected) return;
      target.scrollIntoView?.({ block: arrival.wide ? "nearest" : "start", behavior: "instant" });
      // The redirect of an old address is the first entry of the history (`idx` 0): it moves no focus.
      const idx = (window.history.state as { idx?: unknown } | null)?.idx;
      const heading = target.querySelector("h2");
      if (!arrival.inside || idx === 0 || !heading) return;
      heading.tabIndex = -1;
      heading.dataset.landed = "";
      heading.focus({ preventScroll: true });
    });
  }, [arrival, section]);

  useEffect(() => {
    arrived.add(key);
  }, [key]);
}
