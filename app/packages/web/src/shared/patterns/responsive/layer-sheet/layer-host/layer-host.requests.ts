import * as React from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { PARAM } from "../use-layer.history";

/**
 * Whether no request of the data layer is running (US-QS-32, SG-STATE-02). A layer that needs its data mounts only once the
 * data is there, so an address that names a layer is not "unknown" while the page still loads: the notice of the frame waits
 * for the page to be idle, and a layer that is only slow never flashes it. Without a data layer around the page counts as
 * idle.
 */
export function useRequestsIdle(): boolean {
  const client = React.useContext(QueryClientContext);
  return React.useSyncExternalStore(
    // The cache reports a request that starts during another component's render at once; React refuses to update this
    // frame inside that render, so the report waits for the microtask after it.
    (notify) =>
      client ? client.getQueryCache().subscribe(() => queueMicrotask(notify)) : () => undefined,
    () => (client ? client.isFetching() === 0 : true),
    () => true,
  );
}

/**
 * What the address says about the layers of a frame (US-QS-32): the layer it names (`sheet`) and whether the hold is over
 * (`held`). The hold is over once the address has stood unknown, that is, no layer of the frame has that id, for `ms` while no
 * request ran, or, at the latest, after `capMs`, so a page that keeps fetching still says so. Once it is over it stays over
 * until the address changes or a layer of that id mounts: a request of another part of the page that starts later does not
 * withdraw the notice. The notice shows then. While the page shows a failure (`failed`) the address is not judged: the hold
 * is never over, also for a notice already held (issue 3188).
 */
export function useSheetHold(
  known: ReadonlySet<string>,
  ms: number,
  capMs: number,
  failed: boolean,
) {
  const sheet = useSearchParams()[0].get(PARAM);
  const unknown = sheet !== null && !known.has(sheet) && !failed;
  const idle = useRequestsIdle();
  const [over, setOver] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!unknown) setOver(null);
  }, [unknown, sheet]);
  // The cap runs from the moment the address is unknown, whatever the page fetches.
  React.useEffect(() => {
    if (!unknown) return;
    const timer = setTimeout(() => setOver(sheet), capMs);
    return () => clearTimeout(timer);
  }, [unknown, sheet, capMs]);
  // The hold runs while the page is idle; a request that starts within it starts it again.
  React.useEffect(() => {
    if (!unknown || !idle) return;
    const timer = setTimeout(() => setOver(sheet), ms);
    return () => clearTimeout(timer);
  }, [unknown, idle, sheet, ms]);
  return { sheet, held: unknown && over === sheet };
}
