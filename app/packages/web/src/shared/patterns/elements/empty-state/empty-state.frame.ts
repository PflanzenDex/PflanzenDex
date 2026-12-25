import * as React from "react";
import { FailureReportContext, type ReportFailure } from "./empty-state.report";

/**
 * The frame's side: whether a failure is shown inside it, and the report to provide below. A frame within a frame passes the
 * outer report on, so the outermost frame hears every failure, as it hears every layer. The context it provides is in
 * `empty-state.report.ts`, which the empty state reads; only the frame's hook is here, so the start chunk does not carry it.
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
