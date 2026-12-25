import * as React from "react";

/**
 * What the content of a layer tells its offline note (issue 3223): a `control` needs a connection and gives the reason where
 * it stands; the `bar` of a form gives it right under the title. A write is `kept` while the device is offline and sent later
 * (`useWriteAction`, US-QS-10) or `direct`: it does not pass the outbox and is refused offline (`useRepeatKey`).
 */
export type NetworkNeed = "control" | "bar" | "kept" | "direct";
export type Report = (need: NetworkNeed) => () => void;

/**
 * The report of the enclosing layer. The scope that provides it, and the counts it reads, are in `network-need.scope.tsx`,
 * so the start chunk carries the report only.
 */
export const ReportContext = React.createContext<Report | null>(null);

/** Tells the enclosing layer, before the paint; outside a layer it tells nobody. */
export function useReportNetworkNeed(need: NetworkNeed, needed = true): void {
  const report = React.useContext(ReportContext);
  React.useLayoutEffect(() => (needed ? report?.(need) : undefined), [report, need, needed]);
}
