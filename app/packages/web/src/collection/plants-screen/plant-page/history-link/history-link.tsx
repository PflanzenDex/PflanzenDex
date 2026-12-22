import type { ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { RowChevron } from "@/shared/lists/grouped-list/row-parts/row-parts";
import {
  PLANT_SUBPAGE_PARAM,
  PLANT_TAB_PARAM,
} from "@/shared/patterns/navigation/navigation/navigation";
import { pushedFrom } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import table from "../../plant-layers/plant-layers.de.json";

const t = texts(table);

/** The value of `?page=` that opens the page "Verlauf" of a plant (US-QS-32). */
export const HISTORY_PAGE = "verlauf";

/**
 * The address and history state that push the page "Verlauf" above the plant's page, on the tab it was left on: the page names
 * the plant's page it was opened from, so its chevron and system Back return to the plant (SG-NAV-05, as the notes do). The
 * address carries what the page needs, the tab, and nothing else of the address it is pushed from: a layer (`sheet`), a form or a
 * position of a list would be stale on a page of its own.
 */
function useHistoryLink() {
  const { pathname, search } = useLocation();
  const tab = new URLSearchParams(search).get(PLANT_TAB_PARAM);
  const next = new URLSearchParams();
  if (tab !== null) next.set(PLANT_TAB_PARAM, tab);
  next.set(PLANT_SUBPAGE_PARAM, HISTORY_PAGE);
  return { to: `${pathname}?${next}`, state: pushedFrom(pathname) };
}

/**
 * The first row of the tab "Verlauf": "Wachstum und Kurve", a neutral row with the chevron that pushes the page of the growth,
 * the curve and the readings (US-QS-32, SG-TOUCH-02, SG-BTN-01). The short list of the tab stays below it. Stands in a
 * `GroupedList`.
 */
export function HistoryRow() {
  const link = useHistoryLink();
  return (
    <GroupedList>
      <GroupedRow to={link.to} linkState={link.state} title={t("history.row")} />
    </GroupedList>
  );
}

/**
 * The growth line of "Überblick" as the opener of the same page (US-QS-32): the line stays as the care module words it, and a
 * chevron at its trailing edge says that it opens a view (SG-TOUCH-02). The link is at least 44 px high (SG-TOUCH-01), and a
 * line that is lower stands in its middle, as the chevron does (issue 3069). The line gets 40 px of those, two text lines, from
 * the start: a reading of two lines that arrives after the one-line wait moves nothing (US-QS-32, DS-54).
 */
export function GrowthLink(props: { children: ReactNode }) {
  const link = useHistoryLink();
  return (
    <Link
      to={link.to}
      state={link.state}
      className="flex min-h-11 items-center justify-between gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="grid min-h-10 min-w-0 flex-1 grid-cols-1">{props.children}</span>
      <RowChevron />
    </Link>
  );
}
