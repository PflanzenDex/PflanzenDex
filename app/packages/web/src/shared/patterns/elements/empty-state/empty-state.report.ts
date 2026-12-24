import * as React from "react";

/** Counts one shown failure with the frame around; the returned function takes it off again. */
type ReportFailure = () => () => void;

/**
 * The frame that is told about the failures shown inside it (a `LayerHost`), or none (US-QS-32, SG-NAV-09, issue 3188). It
 * lives next to `EmptyState`, so the empty state imports nothing of the frame and there is no import cycle.
 */
export const FailureReportContext = React.createContext<ReportFailure | null>(null);

/** Tells the frame around that the keeper sees a failure, for as long as it is mounted and `shown`. */
export function useReportFailure(shown: boolean): void {
  const report = React.useContext(FailureReportContext);
  React.useEffect(() => (shown ? report?.() : undefined), [shown, report]);
}

/**
 * The frame's side: whether a failure is shown inside it, and the report to provide below. A frame within a frame passes the
 * outer report on, so the outermost frame hears every failure, as it hears every layer.
 */
export function useFailureReports(): { failed: boolean; report: ReportFailure } {
  const outer = React.useContext(FailureReportContext);
  const [count, setCount] = React.useState(0);
  const own = React.useCallback(() => {
    setCount((n) => n + 1);
    return () => setCount((n) => n - 1);
  }, []);
  return { failed: count > 0, report: outer ?? own };
}
