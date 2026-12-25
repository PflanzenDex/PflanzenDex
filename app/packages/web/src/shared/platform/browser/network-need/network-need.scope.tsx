import * as React from "react";
import { ReportContext, type NetworkNeed, type Report } from "./network-need";

type Needs = Readonly<Record<NetworkNeed, number>>;

const NONE: Needs = { control: 0, bar: 0, kept: 0, direct: 0 };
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

export const useNetworkNeeds = () => React.useContext(NeedsContext);
