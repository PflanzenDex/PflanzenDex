import * as React from "react";

/**
 * What the content of a layer tells its offline note (issue 3223): a `control` needs a connection and gives the reason where
 * it stands; the `bar` of a form gives it right under the title. A write is `kept` while the device is offline and sent later
 * (`useWriteAction`, US-QS-10) or `direct`: it does not pass the outbox and is refused offline (`useRepeatKey`).
 */
export type NetworkNeed = "control" | "bar" | "kept" | "direct";
type Report = (need: NetworkNeed) => () => void;
type Needs = Readonly<Record<NetworkNeed, number>>;

const NONE: Needs = { control: 0, bar: 0, kept: 0, direct: 0 };
const ReportContext = React.createContext<Report | null>(null);
const NeedsContext = React.createContext<Needs>(NONE);

/** The scope of one layer: it counts what its content says about the network, as long as that content is in it. */
export function NetworkScope(props: { children: React.ReactNode }) {
  const [needs, setNeeds] = React.useState<Needs>(NONE);
  const report = React.useCallback<Report>((need) => {
    const count = (by: number) => setNeeds((now) => ({ ...now, [need]: now[need] + by }));
    count(1);
    return () => count(-1);
  }, []);
  return (
    <ReportContext.Provider value={report}>
      <NeedsContext.Provider value={needs}>{props.children}</NeedsContext.Provider>
    </ReportContext.Provider>
  );
}

/** Tells the enclosing layer, before the paint; outside a layer it tells nobody. */
export function useReportNetworkNeed(need: NetworkNeed, needed = true): void {
  const report = React.useContext(ReportContext);
  React.useLayoutEffect(() => (needed ? report?.(need) : undefined), [report, need, needed]);
}

export const useNetworkNeeds = () => React.useContext(NeedsContext);
