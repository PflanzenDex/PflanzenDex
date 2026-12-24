import * as React from "react";
import { QueryClientContext, type QueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { PARAM } from "../use-layer.history";

/** A fact read from the cache of the data layer, followed as it changes; `without` where no data layer is around (a test, a story). */
function useCacheFact(read: (client: QueryClient) => boolean, without: boolean): boolean {
  const client = React.useContext(QueryClientContext);
  return React.useSyncExternalStore(
    (notify) => (client ? client.getQueryCache().subscribe(notify) : () => undefined),
    () => (client ? read(client) : without),
    () => without,
  );
}

/**
 * Whether no request of the data layer is running (US-QS-32, SG-STATE-02). A layer that needs its data mounts only once the
 * data is there, so an address that names a layer is not "unknown" while the page still loads: the notice of the frame waits
 * for the page to be idle, and a layer that is only slow never flashes it. Without a data layer around the page counts as
 * idle.
 */
export function useRequestsIdle(): boolean {
  return useCacheFact((client) => client.isFetching() === 0, true);
}

/**
 * Whether a query the page shows has failed and holds no data (US-QS-32, SG-NAV-09, issue 3188): the layers that would mount
 * with that data never mounted, so an address that names one of them says nothing yet, and the page shows its own error
 * with its retry. A failed refetch that keeps the last data has mounted its layers and does not count.
 */
function useLoadFailed(): boolean {
  return useCacheFact(
    (client) =>
      client
        .getQueryCache()
        .findAll({ type: "active" })
        .some(({ state }) => state.status === "error" && state.data === undefined),
    false,
  );
}

/**
 * What the address says about the layers of a frame (US-QS-32): the layer it names (`sheet`) and whether the hold is over
 * (`held`). The hold is over once the address has stood unknown, that is, no layer of the frame has that id, for `ms` while no
 * request ran, or, at the latest, after `capMs`, so a page that keeps fetching still says so. Once it is over it stays over
 * until the address changes or a layer of that id mounts: a request of another part of the page that starts later does not
 * withdraw the notice. The notice shows then. While a load of the page has failed the address is not judged: the hold is
 * never over, also for a notice already held (issue 3188).
 */
export function useSheetHold(known: ReadonlySet<string>, ms: number, capMs: number) {
  const sheet = useSearchParams()[0].get(PARAM);
  const failed = useLoadFailed();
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
