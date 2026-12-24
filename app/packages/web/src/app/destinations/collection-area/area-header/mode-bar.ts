import { useMemo, useState, type ReactNode } from "react";
import type { ReportActions } from "@/shared/patterns/navigation/page-header/add-action/add-action";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import type { RequestStatus } from "@/shared/patterns/states/request-state/request-state";

/** What the shown mode reports for the bar of the area (SG-HEAD-05). */
export type ModeBar = {
  /** The mode's own entries, "+" last. */
  actions: PageActions | null;
  status: RequestStatus | undefined;
  /** Whether the list of the view was empty when it settled last: a list that loads again keeps the bar of that. */
  wasEmpty: boolean | undefined;
};

const START: ModeBar = { actions: null, status: undefined, wasEmpty: undefined };

/** The states in which a list has settled, and whether it is empty then. A failed or running load settles nothing. */
const EMPTY_WHEN_SETTLED: Partial<Record<RequestStatus, boolean>> = { ready: false, empty: true };

/** The bar of the shown mode. It belongs to the view that reported it: another view starts without any. */
export function useModeBar(view: string): { bar: ModeBar; report: ReportActions } {
  const [bar, setBar] = useState(START);
  const [barView, setBarView] = useState(view);
  if (barView !== view) {
    setBarView(view);
    setBar(START);
  }
  const report = useMemo<ReportActions>(
    () => (actions, status) =>
      setBar((was) => {
        const wasEmpty = (status && EMPTY_WHEN_SETTLED[status]) ?? was.wasEmpty;
        return { actions, status, wasEmpty };
      }),
    [],
  );
  return { bar, report };
}

/**
 * The trailing entries of the bar in their order: the menu "Ansicht" of the area (`menu`) and what the mode reports, "+" last.
 * While the list loads nothing stands left of "+" that could move it or be moved by it (SG-HEAD-05, SG-STATE-02, US-QS-32):
 * the first load shows "+" alone, and a list that loads again keeps its bar, an empty one without "+".
 */
export function barEntries(bar: ModeBar, menu: ReactNode): ReactNode[] {
  const reported = bar.actions ?? [];
  const all = menu ? [menu, ...reported] : [...reported];
  if (bar.status !== "pending" || reported.length === 0 || bar.wasEmpty === false) return all;
  return bar.wasEmpty ? all.slice(0, -1) : all.slice(-1);
}
