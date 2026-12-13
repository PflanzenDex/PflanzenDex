import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  todayAddress,
  type TodaySection,
} from "@/shared/patterns/navigation/navigation/navigation";

/**
 * The former anchors of the sections of "Heute", e.g. `/today#behandlungen` (US-QS-14): old bookmarks still work, the
 * area replaces them by the layer of the same name (US-QS-18).
 */
const TODAY_SECTIONS: Record<TodaySection, string> = {
  treatments: "behandlungen",
  watering: "giessen",
  hints: "fehlt-noch",
};

/** A former address `/today#behandlungen` opens the layer and is replaced by its address (US-QS-18). */
export function useFormerAnchors() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const section = (Object.keys(TODAY_SECTIONS) as TodaySection[]).find(
      (key) => TODAY_SECTIONS[key] === hash.slice(1),
    );
    if (section)
      void navigate(todayAddress(section), { replace: true, state: { keepFocus: true } });
  }, [hash, navigate]);
}
